// Independent tests of docs/specs/m3-recommendations.md milestone D: D3, D4, D5, D7, D8 and D9. D1, D2
// and D6 are covered by test/recommend/advice.ts over the games of recommend.smoke.test.ts and
// recommend.heavy.test.ts (D6's binding of parts is in spec-reasons.test.ts), and D3's golden file and
// fresh process by golden.smoke.test.ts. The full counts of D7 to D9 are in
// test/recommend/spec-sweeps.heavy.test.ts.

import { describe, expect, it } from "vitest";
import { follow, matchFor, plainAnswer } from "../../../../scripts/recommend/drive";
import { formationShares, offenseShares, FORMATION_PLAYS } from "../../src/caller/offense";
import { defenseShares } from "../../src/caller/defense";
import { toSituation } from "../../src/game/situation";
import type { GameState } from "../../src/game/types";
import type { CoachPolicies } from "../../src/loop/coach";
import { asksDefenseEarly, type GameSetup } from "../../src/loop/play";
import { answerSession, replaySession, startSession, type Session } from "../../src/loop/session";
import type { Situation } from "../../../shared/src/types";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { recommendInput } from "../../src/recommend/session";
import { agreement, checkNamed, checkSigns, coached, passShares } from "./spec-plays-checks";
import { at, average, caller, data, drive, inputFor, kit, listAll, match, metInGames, plain, rules } from "./spec-inputs";

const asked = metInGames(3);

describe("D3: the same inputs give the same advice", () => {
  it("1,000 repeat calls, the input left as it was", () => {
    const some = [asked.find((a) => a.request.kind === "offenseCall")!, asked.find((a) => a.request.kind === "defenseCall")!, asked.find((a) => a.request.kind === "try")!, asked.find((a) => a.request.kind === "offenseCall" && a.advice!.decision !== null)!];
    for (const { input, advice } of some) {
      const coach = coached(input!, { rating: 40 });
      const before = JSON.stringify(coach);
      const first = recommend(kit, coach);
      for (let i = 0; i < 250; i++) expect(recommend(kit, coach)).toStrictEqual(first);
      expect(JSON.stringify(coach)).toBe(before);
      expect(recommend(kit, input!)).toStrictEqual(advice);
    }
  }, 30_000);
});

describe("D4: no oracle", () => {
  const same = (a: Situation, b: Situation): boolean => JSON.stringify(a) === JSON.stringify(b);

  interface Seen {
    offense?: Situation;
    defense?: Situation;
    /** Every view their offense called from, in order. */
    readonly offenses: Situation[];
  }

  /** The policies, noting the last view each call was made from, and calling something else from `target`'s. */
  function watched(base: CoachPolicies, seen: Seen, target: Situation | null): CoachPolicies {
    return {
      ...base,
      offenseCall: (view, rng, clock) => {
        seen.offense = view;
        seen.offenses.push(view);
        const c = base.offenseCall(view, rng, clock);
        if (target === null || !same(view, target)) return c;
        return { call: c.call === "insideRun" ? "deepPass" : "insideRun", formation: c.formation === "heavy" ? "shotgun" : "heavy" };
      },
      defenseCall: (view, rng) => {
        seen.defense = view;
        const c = base.defenseCall(view, rng);
        return target !== null && same(view, target) ? (c === "prevent" ? "goalLine" : "prevent") : c;
      },
    };
  }
  const withAway = (setup: GameSetup, coach: CoachPolicies): GameSetup => ({ ...setup, away: { ...setup.away, coach } });

  /** Plays on as `session` under `setup` until the next logged play, and gives both calls. */
  function snapCalls(session: Session, setup: GameSetup, game: ReturnType<typeof matchFor>["game"], path: readonly string[]): { offense: string; defense: string | null } {
    const from = session.run!.events.length;
    let next = answerSession(session, setup, game, { seq: session.request!.seq, path });
    for (;;) {
      if (!next.ok) throw new Error(next.error.message);
      const play = next.session.run!.events.slice(from).find((e) => e.t === "play");
      if (play !== undefined && play.t === "play") return { offense: JSON.stringify(play.offense), defense: play.defense };
      next = answerSession(next.session, setup, game, { seq: next.session.request!.seq, path: plainAnswer(next.session.request!) });
    }
  }

  it.each(["offenseCall", "defenseCall"] as const)("at a human %s, what the other side is about to call changes nothing", (kind) => {
    const { setup: made, game, sidelines } = matchFor(drive, 911);
    const seen: Seen = { offenses: [] };
    const setup = withAway(made, watched(made.away.coach, seen, null));
    let session = startSession(setup, game, "home");
    let checked = 0;
    let earlyOnes = 0;
    let n = 0;
    while (session.request !== null && checked < 6) {
      const { request } = session;
      const input = recommendInput(request, session.run, sidelines, data);
      const advice = input === null ? null : recommend(kit, input);
      if (request.kind === kind && input !== null && input.situation!.phase === "scrimmage" && !(request.kind === "defenseCall" && request.onTry) && n++ % 7 === 0) {
        const path = kind === "offenseCall" ? ["formation", "shotgun", "run", "insideRun"] : advice!.plays[0]!.path;
        // Their defense is asked once our offense is in. Their offense has called by now, unless we can
        // stop a running clock: then we are asked first (asksDefenseEarly), and theirs is the next call made.
        const early = kind === "defenseCall" && asksDefenseEarly(session.run!.state, rules, "home");
        const called = seen.offenses.length;
        const a = snapCalls(session, setup, game, path);
        const target = kind === "offenseCall" ? seen.defense! : seen.offenses[early ? called : called - 1]!;
        const other = withAway(made, watched(made.away.coach, { offenses: [] }, target));
        const twin = replaySession(other, game, "home", session.inputs);
        expect(twin.request).toStrictEqual(request);
        expect(recommend(kit, recommendInput(twin.request!, twin.run, sidelines, data)!)).toStrictEqual(advice);
        const b = snapCalls(twin, other, game, path);
        // The two games really did differ on this snap, in the other side's call only.
        if (kind === "offenseCall") {
          expect(b.defense).not.toBe(a.defense);
          expect(b.offense).toBe(a.offense);
        } else {
          expect(b.offense).not.toBe(a.offense);
          // Asked first, we may answer a snap they then kick on, where no defense is called.
          if (a.defense !== null) expect(b.defense).toBe(a.defense);
          else expect(early).toBe(true);
        }
        checked++;
        if (early) earlyOnes++;
      }
      const next = answerSession(session, setup, game, { seq: request.seq, path: follow({ seed: 911, session, request, input, advice, ms: 0 }) });
      if (!next.ok) throw new Error(next.error.message);
      session = next.session;
    }
    expect(checked).toBe(6);
    // Both orders came up at a defense request.
    if (kind === "defenseCall") expect(earlyOnes).toBeGreaterThan(0);
    if (kind === "defenseCall") expect(earlyOnes).toBeLessThan(6);
  }, 60_000);
});

// [yards to the goal, down, yards to go, period, seconds in the period, lead]
const SPOTS: readonly (readonly [number, number, number, number, number, number])[] = [];
const spots = SPOTS as [number, number, number, number, number, number][];
for (const y of [4, 18, 45, 75, 96]) for (const [down, toGo] of [[1, 10], [2, 4], [3, 1], [3, 12], [4, 2]] as const) for (const [period, clock, lead] of [[1, 600, 0], [4, 80, -5]] as const) spots.push([y, down, Math.min(toGo, y), period, clock, lead]);

describe("D5: centered on the fitted caller", () => {
  const pools = { mine: average(match.sidelines.players.home), theirs: average(match.sidelines.players.away) };
  const PACE = { ...listAll(), config: { ...data.config, weights: { ...data.config.weights, play: { situation: 1, value: 0 } } } };
  const book = recommendKit(PACE, { standouts: false });
  const input = (state: GameState, kind: "offense" | "defense"): RecommendInput => inputFor(state, kind, {}, pools);

  /** The fitted caller's calls here, most common first, from the caller's own shares. */
  function fitted(s: Situation, kind: "offense" | "defense"): string[] {
    let all: { key: string; concept: string; p: number }[];
    if (kind === "defense") all = defenseShares(s, caller).presets.map((x) => ({ key: x.call, concept: x.call, p: x.p }));
    else {
      const leaves = offenseShares(s, caller).leaves.filter((l) => FORMATION_PLAYS.includes(l.call));
      const total = leaves.reduce((a, l) => a + l.p, 0);
      const formations = caller.offense.factors["oFormation"]!.targets;
      all = total === 0 ? [] : leaves.flatMap((l) => {
        const f = formationShares(s, l.call, caller);
        return formations.map((formation, i) => ({ key: `${l.call}/${formation}`, concept: l.call, p: (l.p / total) * (f.weights[i]! / f.total) }));
      });
    }
    const seen = new Set<string>();
    return all
      .filter((c) => c.p > 0 && c.p >= data.config.minShare)
      .map((c, order) => ({ ...c, order }))
      .sort((a, b) => b.p - a.p || a.order - b.order)
      .filter((c) => !seen.has(c.concept) && seen.add(c.concept) !== undefined)
      .slice(0, data.config.listSize)
      .map((c) => c.key);
  }

  it.each(["offense", "defense"] as const)("%s: only situation and matchup, and with no value weight the fitted caller's top calls in share order", (kind) => {
    const short = recommendKit({ ...PACE, config: { ...PACE.config, listSize: data.config.listSize, maxPerConcept: data.config.maxPerConcept } }, { standouts: false });
    let compared = 0;
    let matchup = 0;
    for (const [y, down, toGo, period, clock, lead] of spots) {
      const state = at(y, down, toGo, period, clock, lead);
      for (const o of recommend(plain, input(state, kind))!.plays.concat(recommend(book, input(state, kind))!.plays)) {
        for (const f of o.factors) expect(["situation", "matchup"]).toContain(f.id);
        if (o.factors.some((f) => f.id === "matchup")) matchup++;
      }
      const want = fitted(toSituation(state, rules), kind);
      if (want.length === 0) continue;
      const got = recommend(short, input(state, kind))!.plays.map((o) => (o.call.side === "offense" ? `${o.call.call}/${o.call.formation}` : o.call.call));
      expect(got, `${kind} ${down} and ${toGo} at ${y}, period ${period}`).toEqual(want);
      compared++;
    }
    expect(compared).toBeGreaterThan(40);
    expect(matchup).toBeGreaterThan(0);
  }, 30_000);

  it.each(["offense", "defense"] as const)("%s: equal scores list in catalog order", (kind) => {
    // With neither weight every candidate scores 0, so only the catalog can order them.
    const flat = recommendKit({ ...data, config: { ...data.config, weights: { ...data.config.weights, play: { situation: 0, value: 0 } } } }, { standouts: false });
    let compared = 0;
    for (const [y, down, toGo, period, clock, lead] of spots) {
      const state = at(y, down, toGo, period, clock, lead);
      const s = toSituation(state, rules);
      let want: string[];
      if (kind === "defense") want = defenseShares(s, caller).presets.filter((x) => x.p >= data.config.minShare).map((x) => x.call);
      else {
        const leaves = offenseShares(s, caller).leaves.filter((l) => FORMATION_PLAYS.includes(l.call));
        const total = leaves.reduce((a, l) => a + l.p, 0);
        want = total === 0 ? [] : leaves.flatMap((l) => {
          const f = formationShares(s, l.call, caller);
          const i = f.weights.findIndex((w) => (l.p / total) * (w / f.total) >= data.config.minShare);
          return i < 0 ? [] : [`${l.call}/${caller.offense.factors["oFormation"]!.targets[i]!}`];
        });
      }
      if (want.length < 2) continue;
      const plays = recommend(flat, input(state, kind))!.plays;
      expect(plays.map((o) => o.score)).toEqual(plays.map(() => 0));
      expect(plays.map((o) => (o.call.side === "offense" ? `${o.call.call}/${o.call.formation}` : o.call.call)), `${down} and ${toGo} at ${y}`).toEqual(want.slice(0, data.config.listSize));
      compared++;
    }
    expect(compared).toBeGreaterThan(40);
  }, 30_000);

  it("with standout plays on, personnel may join, and only for kinds with nobody to stand out", () => {
    let entries = 0;
    for (const [y, down, toGo, period, clock, lead] of spots) {
      for (const kind of ["offense", "defense"] as const) {
        for (const f of recommend(kit, input(at(y, down, toGo, period, clock, lead), kind))!.plays.flatMap((o) => o.factors)) {
          expect(["situation", "matchup", "personnel"]).toContain(f.id);
          if (f.details.kind !== "personnel") continue;
          entries++;
          expect(f.details.rows.map((r) => r.kind)).toEqual(f.details.rows.map(() => "noStandout"));
          expect(Object.values(f.parts).map((p) => p.type)).not.toContain("player");
          expect(Object.values(f.parts).map((p) => p.type)).not.toContain("rating");
        }
      }
    }
    expect(entries).toBeGreaterThan(0);
  }, 30_000);
});

describe("D7: named players are on the field and the rating is one the engine reads", () => {
  it("in games, nobody out", () => {
    let players = 0;
    for (const a of asked.filter((_a, i) => i % 3 === 0)) players += checkNamed(a.input!, a.advice!).players;
    expect(players).toBeGreaterThan(100);
  }, 30_000);

  it("with starters out on both sides", () => {
    let players = 0;
    let absences = 0;
    const firsts = (input: Pick<RecommendInput["mine"], "pool">, positions: readonly string[]) => positions.map((x) => input.pool.players.find((p) => p.position === x)!.id);
    for (const a of asked.filter((_a, i) => i % 9 === 0)) {
      const input: RecommendInput = {
        ...a.input!,
        mine: { ...a.input!.mine, unavailable: firsts(a.input!.mine, ["WR", "RB", "CB", "DL"]) },
        theirs: { ...a.input!.theirs, unavailable: firsts(a.input!.theirs, ["WR", "CB", "LB", "OL"]) },
      };
      const n = checkNamed(input, recommend(kit, input)!);
      players += n.players;
      absences += n.absences;
    }
    expect(players).toBeGreaterThan(20);
    expect(absences).toBeGreaterThan(20);
  }, 30_000);
});

describe("D8: coordinator error (a slice; the full count is in the heavy file)", () => {
  const slice = asked.filter((_a, i) => i % 2 === 0);
  const every = recommendKit(listAll(), { standouts: true });

  it("at play calling 99 the perceived edges are the true ones, and at any rating they keep their sign", () => {
    let off = 0;
    for (const a of slice.filter((_a, i) => i % 3 === 0)) {
      expect(checkSigns(every, a.input!, 99).off).toBe(0);
      for (const rating of [0, 30, 65]) off += checkSigns(every, a.input!, rating).off;
    }
    // A weak coordinator does get sizes wrong.
    expect(off).toBeGreaterThan(100);
  }, 60_000);

  it("each option is misjudged on its own, not by one shared error", () => {
    let requests = 0;
    let spread = 0;
    for (const a of slice.filter((_a, i) => i % 3 === 0)) {
      const truth = new Map(recommend(every, coached(a.input!, { rating: 99 }))!.plays.map((o) => [JSON.stringify(o.call), o]));
      const ratios: number[] = [];
      for (const o of recommend(every, coached(a.input!, { rating: 0 }))!.plays) {
        const seen = o.factors.find((f) => f.id === "matchup")?.contribution;
        const real = truth.get(JSON.stringify(o.call))!.factors.find((f) => f.id === "matchup")?.contribution;
        if (seen !== undefined && real !== undefined) ratios.push(seen / real);
      }
      if (ratios.length < 4) continue;
      requests++;
      if (new Set(ratios.map((x) => x.toFixed(6))).size > ratios.length / 2) spread++;
    }
    expect(requests).toBeGreaterThan(20);
    expect(spread).toBe(requests);
  }, 30_000);

  it("true contributions are the value weight times the time scale times the edge", async () => {
    const { createEdges } = await import("../../src/recommend/edges");
    const { createValuer } = await import("../../src/recommend/values");
    const { timeScale } = await import("../../src/recommend/score");
    let compared = 0;
    for (const a of slice.filter((x) => x.request.kind === "offenseCall").slice(0, 40)) {
      const input = coached(a.input!, {});
      const edges = createEdges({ valuer: createValuer(kit.values, input.situation!), teams: { offense: input.mine, defense: input.theirs }, opponent: { side: "defense", style: input.theirs.styles.defense }, observed: [], scouting: 99, data });
      const per = data.config.weights.play.value * timeScale(input.situation!, caller, data.config);
      for (const o of recommend(kit, input)!.plays) {
        const e = edges.offense({ play: o.call.call, formation: (o.call as { formation: string }).formation });
        if (!e.ok) throw new Error("a listed call with no edge");
        for (const id of ["matchup", "personnel"] as const) {
          expect(o.factors.find((f) => f.id === id)?.contribution ?? 0).toBeCloseTo(per * e.contributions[id], 9);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(100);
  }, 30_000);

  it("a better coordinator agrees with the true top pick more often", () => {
    const [low, mid, high] = agreement(kit, slice, [30, 65, 95]) as [number, number, number];
    expect(low).toBeLessThanOrEqual(mid);
    expect(mid).toBeLessThanOrEqual(high);
    expect(low).toBeLessThan(high);
    expect(high).toBeGreaterThan(0.9);
  }, 60_000);
});

describe("D9: run or pass style (a slice; the full count is in the heavy file)", () => {
  it("a pass lean never passes less, and no pick from outside the window tops the list by style", () => {
    const [run, neutral, pass] = passShares(data, asked.filter((_a, i) => i % 2 === 0)) as [number, number, number];
    expect(run).toBeLessThanOrEqual(neutral);
    expect(neutral).toBeLessThanOrEqual(pass);
    expect(run).toBeLessThan(pass);
  }, 60_000);
});
