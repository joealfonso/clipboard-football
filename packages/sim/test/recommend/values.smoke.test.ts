// Engineer's tests for M3 recommendations milestone B: B1 (the mirrored class odds equal the engine's),
// and smoke tests of lineups and values. B2 is test/recommend/value-parity.heavy.test.ts.

import { describe, expect, it } from "vitest";
import { createEngine } from "../../src/engine/resolve";
import { applyEffect, leagueMeans } from "../../src/engine/effects";
import { onField } from "../../src/engine/players";
import { toSituation } from "../../src/game/situation";
import { availablePool, lineup, type Matchup } from "../../src/recommend/lineups";
import { baseOdds, classOdds, labelsFor, oddsKit } from "../../src/recommend/odds";
import { createValuer, valueKit } from "../../src/recommend/values";
import { Rng } from "../../src/rng";
import { scrimmageState } from "../support/engine-fixtures";
import { game, matchupOf, scrimmageCall, teams, valueOfPlay, watchGame } from "./support";

const rules = game.engine.rules;
const personnel = game.engine.personnel;
const PRESETS = Object.keys(personnel.presetPackage);
const players = { home: teams[0]!.pool, away: teams[1]!.pool };
const matchup: Matchup = { offense: { pool: players.home }, defense: { pool: players.away } };

describe("B1: parity of odds", () => {
  it.each([false, true])("every run and pass of 200 seeded games has the engine's class probabilities (standouts %s)", (standouts) => {
    const kit = oddsKit(game.engine, { standouts });
    let checked = 0;
    let tries = 0;
    let worst = 0;
    for (let seed = 1; seed <= 200; seed++) {
      watchGame(seed, standouts, ({ state, offense, defense, players: p, play }) => {
        const probs = (play.detail as Record<string, unknown>)["classProbabilities"] as Record<string, number> | undefined;
        const call = scrimmageCall(offense);
        if (call === null || defense === null || probs === undefined) return;
        const s = toSituation(state, rules);
        const base = baseOdds(kit, call, s, labelsFor(kit, s));
        const m = matchupOf(state, p);
        const card = (x: (typeof m.offense.pool.players)[number]) => p.cards?.home.players.find((y) => y.id === x.id) ?? p.cards?.away.players.find((y) => y.id === x.id) ?? x;
        const on = {
          offense: onField(m.offense.pool, personnel.offense[call.formation]!, "offense"),
          defense: onField(m.defense.pool, personnel.packages[personnel.presetPackage[defense]!]!, "defense"),
          card,
        };
        const mine = classOdds(kit, call, defense, base, s, on);
        expect(Object.keys(probs)).toEqual([...base.classes]);
        base.classes.forEach((c, k) => (worst = Math.max(worst, Math.abs((mine[k] as number) - (probs[c] as number)))));
        checked++;
        if (state.phase === "try") tries++;
      });
    }
    expect(checked).toBeGreaterThan(20_000);
    expect(tries).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(1e-9);
  }, 120_000);
});

describe("lineups", () => {
  it("nobody out: the pool itself, so the engine's own unit", () => {
    expect(availablePool({ pool: players.home, unavailable: [] })).toBe(players.home);
    for (const [f, slots] of Object.entries(personnel.offense)) expect(lineup(players.home, slots, f)).toEqual({ ok: true, field: onField(players.home, slots, f) });
  });

  it("a receiver out moves the next ones up; the only quarterback out leaves no formation; a stranger throws", () => {
    const ids = players.home.players.filter((p) => p.position === "WR").map((p) => p.id);
    const l = lineup(availablePool({ pool: players.home, unavailable: [ids[0]!] }), personnel.offense["shotgun"]!, "shotgun");
    expect(l.ok && l.field["WR"]?.map((p) => p.id)).toEqual(ids.slice(1, 4));
    const noQb = availablePool({ pool: players.home, unavailable: [players.home.players.find((p) => p.position === "QB")!.id] });
    for (const [f, slots] of Object.entries(personnel.offense)) expect(lineup(noQb, slots, f)).toEqual({ ok: false, code: "cannotFieldUnit" });
    expect(() => availablePool({ pool: players.home, unavailable: ["nobody-WR1"] })).toThrow(/nobody-WR1/);
  });
});

describe("values", () => {
  const CALLS = [
    { play: "insideRun", formation: "underCenter" },
    { play: "deepPass", formation: "shotgun" },
    { play: "playAction", formation: "heavy" },
  ];

  it("league-average players: exactly the value with rating effects and standouts off", () => {
    const off = { ...game, engine: { ...game.engine, ratings: { ...game.engine.ratings, effects: [] } } };
    const s = toSituation(scrimmageState(40, 3, 6), rules);
    const league = createValuer(valueKit(game, { standouts: true }), s).against(null);
    const none = createValuer(valueKit(off, { standouts: false }), s).against(matchup);
    for (const c of CALLS) for (const p of PRESETS) expect(league.value(c, p)).toBe(none.value(c, p));
  });

  it("players rated exactly at the league means give every rating effect a multiplier of 1", () => {
    const means = leagueMeans(game.engine.distributions);
    const at = (pool: typeof players.home): typeof players.home => ({
      ...pool,
      players: pool.players.map((p) => ({ ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map((r) => [r, means[p.position]![r]!])) as typeof p.ratings, skills: Object.fromEntries(Object.keys(p.skills).map((r) => [r, means[p.position]![r]!])) })),
    });
    const o = onField(at(players.home), personnel.offense["shotgun"]!, "shotgun");
    const d = onField(at(players.away), personnel.packages["nickel"]!, "nickel");
    for (const e of game.engine.ratings.effects) expect(applyEffect(e, o, d, means).multiplier, e.id).toBe(1);
  });

  it("the mirrored plays: each class's mean over engine draws is near its value, tries included", () => {
    const resolve = createEngine(game.engine);
    const kit = valueKit(game, { standouts: false });
    const rng = Rng.fromSeed(7);
    const states = [scrimmageState(55, 2, 7), scrimmageState(97, 3, 3), scrimmageState(4, 1, 10), scrimmageState(98, 0, 0, { phase: "try", trySpots: { kick: 85, twoPoint: 98 } })];
    for (const state of states) {
      const v = createValuer(kit, toSituation(state, rules));
      for (const c of CALLS.slice(0, 2)) {
        const family = kit.odds.familyOf[c.play]!;
        const classes = game.engine.scrimmage.families[family]!.classes;
        const sums = classes.map(() => ({ n: 0, x: 0, xx: 0 }));
        const call = state.phase === "try" ? { call: "goForTwo", twoPointPlay: c.play, formation: c.formation } : { call: c.play, formation: c.formation };
        for (let i = 0; i < 20_000; i++) {
          const play = resolve(state, call, "nickelCover3", players, rng);
          if ((play.fouls ?? []).length > 0) continue;
          const t = sums[classes.indexOf((play.detail as Record<string, unknown>)["class"] as string)]!;
          const x = valueOfPlay(state, play);
          t.n++;
          t.x += x;
          t.xx += x * x;
        }
        sums.forEach((t, k) => {
          if (t.n < 200) return;
          const mean = t.x / t.n;
          const se = Math.sqrt(Math.max(0, t.xx / t.n - mean * mean) / t.n);
          expect(Math.abs(mean - v.classValues(c)[k]!), `${state.phase} ${state.spot} ${c.play} ${classes[k]}`).toBeLessThanOrEqual(5 * se + 0.02);
        });
      }
    }
  }, 60_000);
});
