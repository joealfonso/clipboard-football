// Independent tests of the rows of docs/specs/m3-m4-reconciliation.md that amend the recommender: CR3
// (confidence and closeCall), CR4 (template ids and typed parts), CR5 (direction and strength), CR8
// (no opponent factors while styles are off), CR9 (style words) and CR11 (who speaks). CR7's rows are
// checked with D7 in spec-plays-checks.ts.

import { describe, expect, it, vi } from "vitest";
import type { FactorEntry, RecommendData, Recommendation } from "../../../shared/src/recommend";
import { createEdges } from "../../src/recommend/edges";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { observedPlays, snapsOf } from "../../src/recommend/tendency";
import { createValuer } from "../../src/recommend/values";
import { watchGame } from "./support";
import { checkReasons } from "./spec-reasons-checks";
import { at, data, inputFor, kit, listAll, metInGames, plain, rules, tryAt } from "./spec-inputs";

vi.setConfig({ testTimeout: 60_000 });

const asked = metInGames(2, 940);
const advised = asked.map((a) => ({ input: a.input!, request: a.request, advice: a.advice! }));
const options = (a: Recommendation) => [...a.plays, ...(a.decision?.options ?? [])];
const lists = (a: Recommendation) => [a.plays, a.decision?.options ?? []];

/** A weak coordinator and a strong one, on the same requests. */
const rated = (input: RecommendInput, rating: number): RecommendInput => {
  const set = <T extends { ratings: object }>(c: T): T => ({ ...c, ratings: { playCalling: rating, scouting: rating, gameManagement: rating } });
  return { ...input, mine: { ...input.mine, staff: { offense: set(input.mine.staff.offense), defense: set(input.mine.staff.defense) } } };
};

/** The CR3 numbers from the options' scores, whatever thresholds `config` holds. */
function checkConfidence(advice: Recommendation, config: RecommendData["config"], seen: Set<number>): void {
  for (const list of lists(advice)) {
    list.forEach((o, i) => {
      const others = list.filter((_x, j) => j !== i).map((x) => x.score);
      if (others.length === 0) return;
      const lead = o.score - Math.max(...others);
      const want = lead >= config.confidence.strong ? 3 : lead >= config.confidence.likes ? 2 : 1;
      expect(o.confidence, `lead ${lead}`).toBe(want);
      seen.add(want);
    });
  }
  const head = advice.decision?.options ?? advice.plays;
  expect(advice.closeCall).toBe(head.length > 1 && head[0]!.score - head[1]!.score < config.closeCall);
}

describe("CR3: confidence and closeCall come from the designed thresholds on score gaps", () => {
  it.each([0, 99])("coordinators rated %i: confident or close by the scores as he sees them", (rating) => {
    const seen = new Set<number>();
    let close = 0;
    for (const a of advised) {
      const advice = recommend(kit, rated(a.input, rating))!;
      checkConfidence(advice, data.config, seen);
      if (advice.closeCall) close++;
    }
    expect(seen).toEqual(new Set([1, 2, 3]));
    expect(close).toBeGreaterThan(0);
    expect(close).toBeLessThan(advised.length);
  }, 30_000);

  it("other thresholds in the data move both", () => {
    const config = { ...data.config, confidence: { likes: 0.05, strong: 0.1 }, closeCall: 0.04 };
    const other = recommendKit({ ...data, config }, { standouts: true });
    const seen = new Set<number>();
    for (const a of advised.filter((_a, i) => i % 3 === 0)) checkConfidence(recommend(other, a.input)!, config, seen);
    expect(seen).toEqual(new Set([1, 2, 3]));
  });
});

describe("CR4: reasons are template ids with typed parts", () => {
  it("every option, factor and clock line met in games", () => {
    let checked = 0;
    for (const a of advised) checked += checkReasons(a.request, a.advice, data.reasons);
    expect(checked).toBeGreaterThan(1000);
  }, 30_000);
});

const factorsOf = (kit_: ReturnType<typeof recommendKit>, input: RecommendInput): readonly FactorEntry[] => options(recommend(kit_, input)!).flatMap((o) => o.factors);

describe("CR5: direction and strength", () => {
  const stepOf = (x: number, s: { clear: number; strong: number }): number => (Math.abs(x) >= s.strong ? 3 : Math.abs(x) >= s.clear ? 2 : 1);

  it("strength is the designed bin of the perceived contribution, and the words go the sign's way", () => {
    const seen = new Set<number>();
    for (const a of advised.filter((_a, i) => i % 2 === 0)) {
      for (const f of factorsOf(kit, rated(a.input, 20))) {
        expect(f.strength).toBe(stepOf(f.contribution, data.config.strength));
        seen.add(f.strength);
        if (f.template === "matchup.good" || f.template === "personnel.better") expect(f.contribution).toBeGreaterThan(0);
        if (f.template === "matchup.bad" || f.template === "personnel.worse") expect(f.contribution).toBeLessThan(0);
        if (f.template === "personnel.weakSpot") {
          const weak = f.parts["weak"];
          expect(weak?.type === "positions" && weak.side).toBe(f.contribution > 0 ? "theirs" : "mine");
        }
        if (f.template === "personnel.edge" || f.template === "personnel.edgeAlone") {
          const strong = f.parts["strong"];
          expect(strong?.type === "positions" && strong.side).toBe(f.contribution > 0 ? "mine" : "theirs");
        }
      }
    }
    expect(seen).toEqual(new Set([1, 2, 3]));
  }, 30_000);

  it("other bins in the data move the steps", () => {
    const strength = { clear: 0.02, strong: 0.05 };
    const other = recommendKit({ ...data, config: { ...data.config, strength } }, { standouts: true });
    for (const f of factorsOf(other, advised[5]!.input)) expect(f.strength).toBe(stepOf(f.contribution, strength));
  });
});

describe("CR8: while styles are off the two opponent factors are exactly zero", () => {
  const events = watchGame(5, false, () => undefined);
  const observed = observedPlays(events, rules);
  const styles = { offense: { passLean: 2, fourthDown: 2, tempo: 2 }, defense: { blitzLean: 2 } } as const;
  const loaded = (input: RecommendInput): RecommendInput => ({ ...input, observed, theirs: { ...input.theirs, styles } });
  const on: RecommendData = { ...data, staff: { ...data.staff, enabled: true } };
  const spots = [inputFor(at(60, 3, 8), "offense"), inputFor(at(60, 1, 10), "offense"), inputFor(at(45, 4, 2), "offense"), inputFor(at(60, 3, 8), "defense"), inputFor(at(75, 2, 4), "defense"), inputFor(tryAt(2, 300, 1), "try")];

  it("a lopsided log and the most leaning coordinator change nothing at all", () => {
    expect(data.staff.enabled).toBe(false);
    expect(observed.length).toBeGreaterThan(80);
    for (const input of spots) {
      const quiet = { ...input, observed: [], theirs: { ...input.theirs, styles: { offense: { passLean: 0, fourthDown: 0, tempo: 0 }, defense: { blitzLean: 0 } } } } as RecommendInput;
      expect(recommend(plain, loaded(input))).toStrictEqual(recommend(plain, quiet));
    }
  });

  it.each(["offense", "defense"] as const)("%s edges: opponentStyle and opponentTendency are 0 off, and not with styles on", (kind) => {
    const input = loaded(inputFor(at(60, 3, 8), kind));
    const edges = (d: RecommendData) => {
      const e = createEdges({
        valuer: createValuer(kit.values, input.situation!),
        teams: kind === "offense" ? { offense: input.mine, defense: input.theirs } : { offense: input.theirs, defense: input.mine },
        opponent: kind === "offense" ? { side: "defense", style: styles.defense } : { side: "offense", style: styles.offense },
        observed: snapsOf(observed, "away", kind === "offense" ? "defense" : "offense"),
        scouting: 95,
        data: d,
      });
      return kind === "offense" ? e.offense({ play: "deepPass", formation: "shotgun" }) : e.defense("nickelCover1Blitz");
    };
    const off = edges(data);
    const shown = edges(on);
    if (!off.ok || !shown.ok) throw new Error("no edge");
    expect(off.contributions.opponentStyle).toBe(0);
    expect(off.contributions.opponentTendency).toBe(0);
    expect(shown.contributions.opponentStyle).not.toBe(0);
    expect(shown.contributions.opponentTendency).not.toBe(0);
  });
});

describe("CR9: his style is said from the axis and step", () => {
  const all = recommendKit(listAll(), { standouts: false });
  it.each([
    ["offense", "passLean", -2],
    ["offense", "passLean", 1],
    ["defense", "blitzLean", -1],
    ["defense", "blitzLean", 2],
  ] as const)("%s %s %i", (kind, axis, step) => {
    // Third and long, where coaches both blitz and pass, on a list long enough to hold them.
    const input = inputFor(at(60, 3, 9), kind, { [axis]: step });
    const lines = options(recommend(all, input)!).flatMap((o) => o.factors).filter((f) => f.id === "coachStyle");
    expect(lines.length).toBeGreaterThan(0);
    const coach = input.mine.staff[kind];
    for (const f of lines) {
      expect(f.template).toBe("coachStyle.lean");
      expect(f.details).toEqual({ kind: "coachStyle", axis, step });
      expect(f.parts["lean"]).toMatchObject({ type: "label", label: data.reasons.words.styles[axis][step + 2] });
      expect(f.parts["coach"]).toMatchObject({ type: "label", label: coach.name });
    }
  });
});

describe("CR11: who speaks, and which rating judged it", () => {
  it("decisions and timeouts by game management, plays by play calling, the defense by its own coordinator", () => {
    for (const a of advised) {
      const speaker = a.request.kind === "defenseCall" ? "defense" : "offense";
      expect(a.advice.coach.role).toBe(speaker);
      expect(a.advice.coach.name).toBe(a.input.mine.staff[speaker].name);
      expect(a.advice.coach.judgedBy).toBe(a.advice.decision === null ? "playCalling" : "gameManagement");
    }
    for (const kind of ["offense", "defense"] as const) {
      const state = { ...at(35, 1, 10, 4, 4, -2), clockRunning: true, ...(kind === "offense" ? {} : { possession: "away" as const }) };
      const advice = recommend(plain, inputFor({ ...state, phase: "kickoff" }, "continue"))!;
      expect(advice.coach).toMatchObject({ role: "defense", judgedBy: "gameManagement" });
    }
  });

  it("the punt and field goal values move with game management and not with play calling", () => {
    let kicks = 0;
    let moved = 0;
    for (let y = 30; y <= 50; y += 5) {
      const points = (o: { playCalling: number; gameManagement: number }) => recommend(plain, inputFor(at(y, 4, 4), "offense", o))!.decision!.options.filter((x) => x.id !== "go").map((x) => [x.id, x.expectedPoints] as const);
      const sharp = points({ playCalling: 99, gameManagement: 99 });
      expect(points({ playCalling: 0, gameManagement: 99 })).toStrictEqual(sharp);
      const dull = new Map(points({ playCalling: 99, gameManagement: 0 }));
      for (const [id, x] of sharp) {
        if (!dull.has(id)) continue;
        kicks++;
        if (dull.get(id) !== x) moved++;
      }
    }
    expect(kicks).toBeGreaterThan(3);
    expect(moved).toBeGreaterThan(0);
  });
});
