// Engineer's tests for milestone D: the advice met in a dozen seeded games, its reasons, its
// determinism and the parts of the wiring the review asked to cover. The full criteria tests are the
// test-writer's; the 200-game run is recommend.heavy.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { REPO } from "../../../../scripts/game/data";
import { driveGame, driveKit, seatOf, type Asked, type Drive } from "../../../../scripts/recommend/drive";
import { loadRecommendData } from "../../../../scripts/recommend/data";
import type { Player } from "../../../shared/src/engine";
import type { RecommendData, Staff } from "../../../shared/src/recommend";
import type { Situation } from "../../../shared/src/types";
import { toSituation } from "../../src/game/situation";
import { checkPath } from "../../src/loop/session";
import { formationShares, offenseShares } from "../../src/caller/offense";
import { offensePrior } from "../../src/recommend/belief";
import { timeoutLegal } from "../../src/recommend/clock";
import { createEdges } from "../../src/recommend/edges";
import { misjudgment } from "../../src/recommend/perceive";
import { renderReason } from "../../src/recommend/reasons";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { observedPlays, snapsOf } from "../../src/recommend/tendency";
import { createValuer } from "../../src/recommend/values";
import { Rng } from "../../src/rng";
import { scrimmageState } from "../support/engine-fixtures";
import { checkAdvice } from "./advice";
import { game, watchGame } from "./support";

// Whole games are played here. These check the advice, not its speed, so a busy machine gets time.
vi.setConfig({ testTimeout: 60_000 });

const data = loadRecommendData(game);
const kit = recommendKit(data, { standouts: true });
const league = driveKit(game, 2026);
const base: Omit<Drive, "choose"> = { data, kit, league, leagueSeed: 2026, standouts: true };

/** Any of the options on offer, so the games also go through calls the headline would not reach. */
function wander(seed: number): Drive["choose"] {
  const rng = Rng.fromSeed(seed);
  const any = <T>(xs: readonly T[]): T => xs[Math.floor(rng.nextFloat() * xs.length)] as T;
  return ({ request, advice }) => {
    if (advice !== null && advice.plays.length > 0) return any([...advice.plays, ...(advice.decision?.options ?? []), ...(advice.clock === null ? [] : [advice.clock])]).path;
    const screen = request.screens[0]!;
    const o = screen.options.filter((x) => x.legal && x.opens === undefined && x.id !== "timeout");
    return [any(o).id];
  };
}

const asked: Asked[] = [];
for (let g = 0; g < 8; g++) driveGame({ ...base, choose: wander(g) }, 700 + g, seatOf(g), (a) => asked.push(a));
const advised = asked.filter((a) => a.advice !== null);

describe("recommendations met in games", () => {
  it("every offense, defense and try request gets a sound list, and nothing else does", () => {
    expect(advised.length).toBeGreaterThan(800);
    for (const a of asked) {
      const talks = ["offenseCall", "defenseCall", "try"].includes(a.request.kind) || (a.request.kind === "continue" && timeoutLegal(a.request));
      expect(a.advice !== null).toBe(talks);
      checkAdvice(a, data);
    }
    expect(advised.some((a) => a.request.kind === "try")).toBe(true);
    expect(advised.some((a) => a.request.kind === "defenseCall" && a.request.onTry)).toBe(true);
  });

  it("asks again, gets the same", () => {
    for (const a of advised.filter((_a, i) => i % 40 === 0)) for (let n = 0; n < 5; n++) expect(recommend(kit, a.input!)).toEqual(a.advice);
  });

  it("opponent factors stay out while styles are off", () => {
    expect(data.staff.enabled).toBe(false);
    expect(advised.flatMap((a) => a.advice!.plays.flatMap((o) => o.factors)).filter((f) => f.id === "opponentStyle" || f.id === "opponentTendency")).toEqual([]);
  });
});

describe("with coordinators' styles on (milestone H's switch, in a copy of the data)", () => {
  const on: RecommendData = { ...data, staff: { ...data.staff, enabled: true } };
  it("the opponent's style and habits show up with their own words", () => {
    const words = new Set<string>();
    const a = advised.filter((x) => x.input!.observed.length > 90);
    for (const x of a) {
      const styles = { offense: { passLean: 2, fourthDown: 1, tempo: 0 }, defense: { blitzLean: 2 } } as const;
      const input: RecommendInput = { ...x.input!, theirs: { ...x.input!.theirs, styles } };
      const advice = recommend(recommendKit(on, { standouts: true }), input)!;
      for (const f of advice.plays.flatMap((o) => o.factors)) if (f.label === "mixed" || f.id === "opponentStyle") words.add(renderReason(f, data.reasons));
    }
    expect([...words].some((w) => w === "Their coordinator leans hard toward the blitz.")).toBe(true);
    expect([...words].some((w) => w === "Their coordinator leans hard toward the pass.")).toBe(true);
    expect([...words].some((w) => /^.+: .+ on \d+ of their \d+ snaps so far, about \d+ expected\.$/.test(w))).toBe(true);
  });
});

describe("the wrong team's snaps", () => {
  const events = watchGame(5, false, () => undefined);
  const all = observedPlays(events, game.engine.rules);
  const a = advised.find((x) => x.request.kind === "offenseCall")!;
  const edges = (observed: typeof all, offenseTeam?: "home" | "away") =>
    createEdges({
      valuer: createValuer(kit.values, a.input!.situation!),
      teams: { offense: a.input!.mine, defense: a.input!.theirs },
      opponent: { side: "defense", style: { blitzLean: 0 } },
      observed,
      ...(offenseTeam === undefined ? {} : { offenseTeam }),
      scouting: 50,
      data,
    });
  it("are refused, mixed in or on their own", () => {
    expect(() => edges(all)).toThrow(/another team/);
    expect(() => edges(snapsOf(all, "away", "defense"), "away")).toThrow(/another team/);
    expect(() => edges(snapsOf(all, "away", "defense"), "home")).not.toThrow();
  });
  it("snapsOf splits a game's snaps without losing one", () => {
    expect(snapsOf(all, "home", "offense").length + snapsOf(all, "home", "defense").length).toBe(all.length);
    expect(snapsOf(all, "home", "offense")).toEqual(snapsOf(all, "away", "defense"));
  });
});

describe("where the fitted caller never runs a play", () => {
  /** A share of 0 for every run and pass. */
  const never = (s: Situation) => offenseShares(s, game.engine.caller).leaves.every((l) => l.p === 0 || !["run", "pass"].some((c) => isPlay(l.call, c)));
  const isPlay = (call: string, screen: string) => game.engine.caller.catalog.screens.find((s) => s.id === `offense.${screen}`)!.choices.some((c) => c.id === call);
  const states: Situation[] = [];
  for (const down of [1, 2, 3, 4]) for (const spot of [2, 20, 35, 60, 90, 99]) for (const toGo of [1, 5, 9, 15]) for (const lead of [-20, -5, 0, 3, 24]) for (const [period, clock] of [[1, 600], [2, 30], [4, 100], [4, 20]] as const) {
    states.push(toSituation({ ...scrimmageState(spot, down, toGo), period, clock, score: { home: 20 + lead, away: 20 } }, game.engine.rules));
  }
  it("the offense still has runs and passes to choose from, and elsewhere they are the caller's own shares", () => {
    const empty = states.filter(never);
    expect(empty.length).toBeGreaterThan(5);
    for (const s of empty) {
      const b = offensePrior(s, data);
      expect(b.reduce((x, c) => x + c.p, 0)).toBeCloseTo(1, 9);
      expect(b.length).toBeGreaterThan(5);
    }
    const kickers = [-20, -10, 2, 10, 16].map((lead) => toSituation({ ...scrimmageState(98, 0, 0), phase: "try", trySpots: { kick: 85, twoPoint: 98 }, period: 3, score: { home: 20 + lead, away: 20 } }, game.engine.rules));
    expect(kickers.some((x) => offenseShares(x, game.engine.caller).leaves[0]!.p === 1)).toBe(true);
    for (const x of kickers) expect(offensePrior(x, data).reduce((sum, c) => sum + c.p, 0)).toBeCloseTo(1, 9);
    const s = states.find((x) => !never(x) && x.down === 3)!;
    const leaf = offenseShares(s, game.engine.caller).leaves.filter((l) => isPlay(l.call, "run") || isPlay(l.call, "pass"));
    const total = leaf.reduce((x, l) => x + l.p, 0);
    const got = offensePrior(s, data).filter((c) => c.call === leaf[0]!.call);
    const f = formationShares(s, leaf[0]!.call, game.engine.caller);
    expect(got.map((c) => c.p)).toEqual(f.weights.map((x) => (leaf[0]!.p / total) * (x / f.total)));
  });
});

describe("who can't play", () => {
  const a = advised.find((x) => x.request.kind === "offenseCall" && x.input!.situation!.down === 1)!;
  const input = a.input!;
  const first = (players: readonly Player[], position: string) => players.find((p) => p.position === position)!;

  it("a receiver who is out: named, with the stand-in", () => {
    const out = first(input.mine.pool.players, "WR");
    const next = input.mine.pool.players.filter((p) => p.position === "WR");
    const advice = recommend(kit, { ...input, mine: { ...input.mine, unavailable: [out.id] } })!;
    const f = advice.plays.flatMap((o) => o.factors).filter((x) => x.id === "availability");
    expect(f.length).toBeGreaterThan(0);
    for (const x of f) {
      expect(x.template).toBe("availability.replaced");
      expect(renderReason(x, data.reasons)).toMatch(new RegExp(`^#\\d+ ${out.name} is out\\. #\\d+ .+ steps in\\.$`));
      expect(x.details.kind === "availability" && x.details.absences.every((y) => y.out.id === out.id && next.some((p) => p.id === y.in?.id))).toBe(true);
    }
  });

  it("an opponent's unit that can't line up any more: no stand-in is made up", () => {
    // Every cornerback but two out: nickel and dime can't be filled, so the defense expects base only.
    const corners = input.theirs.pool.players.filter((p) => p.position === "CB").slice(2).map((p) => p.id);
    const advice = recommend(kit, { ...input, theirs: { ...input.theirs, unavailable: corners } })!;
    const lost = advice.plays.flatMap((o) => o.factors).filter((x) => x.id === "availability");
    expect(lost.length).toBeGreaterThan(0);
    for (const x of lost) {
      expect(x.template).toBe("availability.unitLost");
      expect(renderReason(x, data.reasons)).toMatch(/ is out, so they can't line up in (nickel|dime)/);
    }
  });

  const slots = (formation: string): Readonly<Record<string, number | undefined>> => game.engine.personnel.offense[formation]!;
  it("our own unit that can't line up is not on the list", () => {
    const backs = input.mine.pool.players.filter((p) => p.position === "RB").map((p) => p.id);
    const advice = recommend(kit, { ...input, mine: { ...input.mine, unavailable: backs } })!;
    for (const o of advice.plays) expect(slots((o.call as { formation: string }).formation)["RB"] ?? 0).toBe(0);
  });
});

describe("designs", () => {
  const tagConfig: unknown = JSON.parse(readFileSync(join(REPO, "data/plays/config.json"), "utf8"));
  const run = (id: string, situations: readonly string[]) => ({ id, formation: "underCenter", concept: "insideRun", tags: { situations } });
  it("a recommended call names the design whose tags fit, then the one called least", () => {
    const a = advised.find((x) => x.advice!.plays.some((o) => o.call.call === "insideRun" && o.call.side === "offense" && o.call.formation === "underCenter") && x.input!.situation!.yardsToGo <= 2 && x.input!.situation!.down === 3)!;
    const designs = (called: Record<string, number>) => ({ offense: [run("plain", []), run("other", []), run("short", ["shortYardage"])], defense: [], config: tagConfig, called }) as unknown as NonNullable<RecommendInput["designs"]>;
    const pick = (input: RecommendInput) => recommend(kit, input)!.plays.find((o) => o.call.call === "insideRun")!.design;
    expect(pick({ ...a.input!, designs: designs({}) })).toBe("short");
    const long = { ...a.input!, situation: { ...a.input!.situation!, yardsToGo: 8 } };
    const lists = recommend(kit, { ...long, designs: designs({ plain: 1 }) })!.plays;
    for (const o of lists) if (o.call.call === "insideRun") expect(o.design).toBe("other");
    expect(a.advice!.plays.every((o) => !("design" in o))).toBe(true);
  });
});

describe("a coordinator's error", () => {
  it("is always above 0, 1 on average, gone at 99, and the same for the same snap", () => {
    const line = data.config.error;
    const draws: number[] = [];
    for (let snap = 0; snap < 400; snap++) {
      const m = misjudgment(9, snap, "offenseCall", 30, line, 10, 5);
      for (let o = 0; o < 10; o++) for (let f = 0; f < 5; f++) draws.push(m.at(o, f));
      if (snap === 3) expect(misjudgment(9, snap, "offenseCall", 30, line, 10, 5).at(4, 2)).toBe(m.at(4, 2));
    }
    expect(Math.min(...draws)).toBeGreaterThan(0);
    expect(draws.reduce((a, b) => a + b, 0) / draws.length).toBeCloseTo(1, 1);
    expect(misjudgment(9, 1, "offenseCall", 99, line, 10, 5).at(1, 1)).toBe(1);
  });

  it("average players, styles neutral, play calling 99: only the situation and the matchup, and with no value weight the book's own order", () => {
    const flat = (rating: number): Staff => {
      const s = a.input!.mine.staff;
      return { offense: { ...s.offense, ratings: { ...s.offense.ratings, playCalling: rating }, style: { passLean: 0, fourthDown: 0, tempo: 0 } }, defense: { ...s.defense, ratings: { ...s.defense.ratings, playCalling: rating }, style: { blitzLean: 0 } } };
    };
    const a = advised.find((x) => x.request.kind === "offenseCall")!;
    const means = kit.values.odds.means;
    const average = (t: RecommendInput["mine"]) => ({ ...t, staff: flat(99), pool: { ...t.pool, players: t.pool.players.map((p) => ({ ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map((r) => [r, means[p.position]![r]!])) as Player["ratings"], skills: Object.fromEntries(Object.keys(p.skills).map((r) => [r, means[p.position]![r]!])) })) } });
    const input: RecommendInput = { ...a.input!, mine: average(a.input!.mine), theirs: { ...a.input!.theirs, pool: average({ ...a.input!.theirs, staff: flat(99) }).pool } };
    const plain = recommend(recommendKit(data, { standouts: false }), input)!;
    expect(new Set(plain.plays.flatMap((o) => o.factors.map((f) => f.id)))).toEqual(new Set(["situation", "matchup"]));
    const star = recommend(kit, input)!;
    for (const f of star.plays.flatMap((o) => o.factors)) if (f.details.kind === "personnel") expect(f.details.rows.every((r) => r.kind === "noStandout")).toBe(true);
    const book = { ...data, config: { ...data.config, weights: { ...data.config.weights, play: { situation: 1, value: 0 } } } };
    const shares = recommend(recommendKit(book, { standouts: false }), input)!.plays.map((o) => o.share);
    expect(shares).toEqual([...shares].sort((x, y) => y - x));
  });
});

it("every path given is one the request takes", () => {
  for (const a of advised) for (const o of a.advice!.plays) expect(checkPath(a.request, o.path)).toBeNull();
});
