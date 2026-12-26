// The checks of D7 (named players), D8 (coordinator error) and D9 (style), used by the quick slice in
// spec-plays.test.ts and by the full count in test/recommend/spec-sweeps.heavy.test.ts.

import { expect } from "vitest";
import type { Asked } from "../../../../scripts/recommend/drive";
import type { Player, Position, TeamPool } from "../../../shared/src/engine";
import type { DecisionOption, PlayOption, RecommendData, Recommendation } from "../../../shared/src/recommend";
import { PASS_PLAYS } from "../../src/caller/offense";
import { onField } from "../../src/engine/players";
import { recommend, recommendKit, type RecommendInput, type RecommendKit } from "../../src/recommend/recommend";
import { game } from "./support";

const { personnel, ratings, standouts } = game.engine;

type Unit = Record<string, readonly Player[]>;
const without = (pool: TeamPool, out: readonly string[] = []): TeamPool => ({ ...pool, players: pool.players.filter((p) => !out.includes(p.id)) });
const field = (pool: TeamPool, slots: Partial<Record<Position, number>>, what: string): Unit => onField(pool, slots, what) as unknown as Unit;
const cardValue = (cards: TeamPool, p: Player, rating: string): number => {
  const card = cards.players.find((c) => c.id === p.id) ?? p;
  return (card.ratings as unknown as Record<string, number>)[rating] ?? card.skills[rating]!;
};

/** D7 and CR7: every player and rating a personnel or availability detail names. Returns how many were checked. */
export function checkNamed(input: RecommendInput, advice: Recommendation): { players: number; nobody: number; absences: number } {
  let players = 0;
  let nobody = 0;
  let absences = 0;
  const defending = input.request.kind === "defenseCall";
  const teams = defending ? { offense: input.theirs, defense: input.mine } : { offense: input.mine, defense: input.theirs };
  const mineSide = defending ? "defense" : "offense";
  const sideOf = (whose: "mine" | "theirs") => (whose === "mine" ? mineSide : mineSide === "offense" ? "defense" : "offense");
  const out = [...(input.mine.unavailable ?? []), ...(input.theirs.unavailable ?? [])];

  for (const f of advice.plays.flatMap((o) => o.factors)) {
    const d = f.details;
    if (d.kind === "personnel") {
      const pkg = personnel.presetPackage[d.preset]!;
      const slots = { offense: personnel.offense[d.call.formation]!, defense: personnel.packages[pkg]! };
      // Full strength is what the rows read; a named man must also be on the field today.
      const full = { offense: field(teams.offense.pool, slots.offense, d.call.formation), defense: field(teams.defense.pool, slots.defense, pkg) };
      const today = { offense: field(without(teams.offense.pool, teams.offense.unavailable), slots.offense, d.call.formation), defense: field(without(teams.defense.pool, teams.defense.unavailable), slots.defense, pkg) };
      const named = (p: { id: string; side: "mine" | "theirs"; rating: string; value: number; position: Position }): void => {
        const side = sideOf(p.side);
        const on = (today[side][p.position] ?? []).find((x) => x.id === p.id);
        expect(on, `${p.id} on the ${side} for ${d.call.formation} against ${d.preset}`).toBeDefined();
        expect(out).not.toContain(p.id);
        expect(p.value).toBe(cardValue(teams[side].cards ?? teams[side].pool, on!, p.rating));
        players++;
      };
      for (const row of d.rows) {
        if (row.kind === "effect") {
          const effect = ratings.effects.find((e) => e.id === row.id)!;
          expect(effect, row.id).toBeDefined();
          expect(row.label).toBe((effect as unknown as { label: string }).label);
          for (const whose of ["mine", "theirs"] as const) {
            const side = sideOf(whose);
            const reads = effect.inputs.filter((i) => i.side === side);
            for (const g of row.groups[whose]) {
              expect(reads.map((i) => `${i.position}.${i.rating}`)).toContain(`${g.position}.${g.rating}`);
              const unit = full[side][g.position]!;
              const cards = teams[side].cards ?? teams[side].pool;
              expect(g.average).toBeCloseTo(unit.reduce((a, p) => a + cardValue(cards, p, g.rating), 0) / unit.length, 9);
            }
            const lead = row.leaders[whose];
            if (lead === null) continue;
            expect(reads.map((i) => `${i.position}.${i.rating}`)).toContain(`${lead.position}.${lead.rating}`);
            named(lead);
          }
        } else if (row.kind === "standout") {
          const kind = standouts.kinds.find((k) => k.id === row.id)!;
          for (const p of row.players) {
            expect(kind.ratings).toContain(p.rating);
            expect(kind.positions).toContain(p.position);
            named(p);
          }
        } else {
          expect(standouts.kinds.map((k) => k.id)).toContain(row.id);
          expect(Object.keys(row).sort()).toEqual(["classes", "id", "kind", "multiplier", "points", "side"]);
          nobody++;
        }
      }
    }
    if (d.kind === "availability") {
      for (const a of d.absences) {
        const side = sideOf(a.out.side);
        const slots = (side === "offense" ? personnel.offense : personnel.packages)[a.unit]!;
        const usual = Object.values(field(teams[side].pool, slots, a.unit)).flat().map((p) => p.id);
        expect(usual, `${a.out.id} in ${a.unit}`).toContain(a.out.id);
        expect(teams[side].unavailable).toContain(a.out.id);
        if (a.in !== null) {
          const now = Object.values(field(without(teams[side].pool, teams[side].unavailable), slots, a.unit)).flat().map((p) => p.id);
          expect(now).toContain(a.in.id);
          expect(usual).not.toContain(a.in.id);
          expect(a.in.side).toBe(a.out.side);
        }
        absences++;
      }
    }
  }
  return { players, nobody, absences };
}

/** A copy of an input with both coordinators rated and leaning as given. */
export function coached(input: RecommendInput, o: { rating?: number; passLean?: -2 | 0 | 2 }): RecommendInput {
  const { offense, defense } = input.mine.staff;
  const ratings_ = <T extends { ratings: Record<"playCalling" | "scouting" | "gameManagement", number> }>(c: T) => ({ ...c.ratings, playCalling: o.rating ?? 99 });
  return { ...input, mine: { ...input.mine, staff: { offense: { ...offense, ratings: ratings_(offense), style: { passLean: o.passLean ?? 0, fourthDown: 0, tempo: 0 } }, defense: { ...defense, ratings: ratings_(defense), style: { blitzLean: 0 } } } } };
}

const callKey = (o: PlayOption | DecisionOption): string => JSON.stringify(o.call);
const VALUE = ["matchup", "opponentStyle", "opponentTendency", "personnel", "availability"];

/** D8: a perceived contribution has the true one's sign, and is there exactly when the true one is. Returns how many were compared and how many differ in size. */
export function checkSigns(kit: RecommendKit, input: RecommendInput, rating: number): { compared: number; off: number } {
  const truth = recommend(kit, coached(input, { rating: 99 }))!;
  const seen = recommend(kit, coached(input, { rating }))!;
  const byCall = new Map(truth.plays.map((o) => [callKey(o), o]));
  let compared = 0;
  let off = 0;
  for (const o of seen.plays) {
    const real = byCall.get(callKey(o))!;
    for (const id of VALUE) {
      const a = o.factors.find((f) => f.id === id)?.contribution ?? 0;
      const b = real.factors.find((f) => f.id === id)?.contribution ?? 0;
      expect(Math.sign(a), `${id} of ${callKey(o)}`).toBe(Math.sign(b));
      if (b === 0) continue;
      compared++;
      if (Math.abs(a / b - 1) > 0.01) off++;
    }
  }
  return { compared, off };
}

/** D8: the share of requests whose top pick at each rating is the sigma 0 top pick. */
export function agreement(kit: RecommendKit, asked: readonly Asked[], at: readonly number[]): number[] {
  const hits = at.map(() => 0);
  for (const { input } of asked) {
    const best = callKey(recommend(kit, coached(input!, { rating: 99 }))!.plays[0]!);
    at.forEach((rating, i) => {
      if (callKey(recommend(kit, coached(input!, { rating }))!.plays[0]!) === best) hits[i]!++;
    });
  }
  return hits.map((h) => h / asked.length);
}

/** D9 over the offense's requests: the share of top picks that pass at -2, 0 and +2, and no style win from outside the window. */
export function passShares(data: RecommendData, asked: readonly Asked[]): number[] {
  // A list long enough to hold every candidate shows the score each had before style.
  const all = recommendKit({ ...data, config: { ...data.config, listSize: 200, maxPerConcept: 200 } }, { standouts: true });
  const offense = asked.filter((a) => a.request.kind === "offenseCall");
  return ([-2, 0, 2] as const).map((passLean) => {
    let passes = 0;
    for (const { input } of offense) {
      const plays = recommend(all, coached(input!, { passLean }))!.plays;
      const before = (o: PlayOption): number => o.score - (o.factors.find((f) => f.id === "coachStyle")?.contribution ?? 0);
      const top = plays[0]!;
      const best = Math.max(...plays.map(before));
      expect(before(top), "a top pick from outside the style window").toBeGreaterThanOrEqual(best - data.config.coachStyle.window - 1e-9);
      for (const o of plays) if (o.factors.some((f) => f.id === "coachStyle")) expect(before(o)).toBeGreaterThanOrEqual(best - data.config.coachStyle.window - 1e-9);
      if (top.call.side === "offense" && (PASS_PLAYS as readonly string[]).includes(top.call.call)) passes++;
    }
    return passes / offense.length;
  });
}
