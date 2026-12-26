// Independent tests of docs/specs/m3-recommendations.md D10 and D11, the latter as amended by
// docs/specs/m3-m4-reconciliation.md PR1 (the playbook's own tags) and PR2 (values stay at the call).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../../../scripts/game/data";
import type { Position, TeamPool } from "../../../shared/src/engine";
import type { FactorEntry, PlayOption, Recommendation } from "../../../shared/src/recommend";
import { onField } from "../../src/engine/players";
import { createEdges } from "../../src/recommend/edges";
import type { GameState } from "../../src/game/types";
import type { DesignChoices } from "../../src/recommend/designs";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { createValuer } from "../../src/recommend/values";
import { game } from "./support";
import { at, data, inputFor, kit, listAll, plain, tryAt } from "./spec-inputs";

const { offense: FORMATIONS, packages: PACKAGES, presetPackage } = game.engine.personnel;
const every = recommendKit(listAll(), { standouts: true });

const unit = (pool: TeamPool, slots: Partial<Record<Position, number>>, name: string): string[] => Object.values(onField(pool, slots, name)).flat().map((p) => p.id);
const without = (pool: TeamPool, id: string): TeamPool => ({ ...pool, players: pool.players.filter((p) => p.id !== id) });
const nth = (pool: TeamPool, position: Position, n: number): string => pool.players.filter((p) => p.position === position)[n]!.id;
const availability = (o: PlayOption): FactorEntry | undefined => o.factors.find((f) => f.id === "availability");
const STATES: readonly GameState[] = [at(75, 1, 10), at(40, 3, 8, 3, 500, -3), at(12, 2, 4, 4, 300, 4)];

const own = (o: PlayOption): string => (o.call.side === "offense" ? o.call.formation! : presetPackage[o.call.call]!);

/** The availability edge of an option's call with one of my players out: milestone B's own value. */
function edge(base: RecommendInput, kind: "offense" | "defense", id: string, o: PlayOption): number {
  const mine = { ...base.mine, unavailable: [id] };
  const edges = createEdges({
    valuer: createValuer(every.values, base.situation!),
    teams: kind === "offense" ? { offense: mine, defense: base.theirs } : { offense: base.theirs, defense: mine },
    opponent: kind === "offense" ? { side: "defense", style: base.theirs.styles.defense } : { side: "offense", style: base.theirs.styles.offense },
    observed: [],
    scouting: 99,
    data,
  });
  const r = o.call.side === "offense" ? edges.offense({ play: o.call.call, formation: o.call.formation! }) : edges.defense(o.call.call);
  if (!r.ok) throw new Error("a listed call with no edge");
  return r.contributions.availability;
}

describe("D10: a player marked out shows up where he was, and nowhere else", () => {
  it.each([
    ["offense", "WR", 2],
    ["offense", "WR", 0],
    ["offense", "TE", 1],
    ["defense", "CB", 2],
    ["defense", "LB", 2],
  ] as const)("my %s %s number %i", (kind, position, n) => {
    let inUnit = 0;
    let outside = 0;
    for (const state of STATES) {
      const base = inputFor(state, kind);
      const pool = base.mine.pool;
      const id = nth(pool, position, n);
      const slots = kind === "offense" ? FORMATIONS : PACKAGES;
      const advice = recommend(every, { ...base, mine: { ...base.mine, unavailable: [id] } })!;
      for (const o of advice.plays) {
        const name = own(o);
        const usual = unit(pool, slots[name]!, name);
        const f = availability(o);
        if (!usual.includes(id)) {
          expect(f, `${JSON.stringify(o.call)}: he was never in ${name}`).toBeUndefined();
          outside++;
          continue;
        }
        // "A factor whose contribution is exactly zero for an option is left out" (Factors, and D6):
        // a call whose worth his replacement can't move has no availability factor, D10 or not.
        if (edge(base, kind, id, o) === 0) {
          expect(f, JSON.stringify(o.call)).toBeUndefined();
          continue;
        }
        inUnit++;
        expect(f, `${JSON.stringify(o.call)}: he was in ${name}`).toBeDefined();
        const replacement = unit(without(pool, id), slots[name]!, name).filter((x) => !usual.includes(x));
        expect(replacement).toHaveLength(1);
        const details = f!.details.kind === "availability" ? f!.details.absences : [];
        expect(details.map((a) => [a.out.id, a.in?.id, a.unit, a.out.side])).toEqual([[id, replacement[0], name, "mine"]]);
      }
    }
    expect(inUnit).toBeGreaterThan(5);
    expect(outside).toBeGreaterThan(0);
  }, 30_000);

  it("their receiver out: every one of my defense options, naming him and his replacement", () => {
    for (const state of STATES) {
      const base = inputFor(state, "defense");
      const id = nth(base.theirs.pool, "WR", 0);
      const plays = recommend(every, { ...base, theirs: { ...base.theirs, unavailable: [id] } })!.plays;
      expect(plays.length).toBeGreaterThan(5);
      for (const o of plays) {
        const d = availability(o)?.details;
        const absences = d?.kind === "availability" ? d.absences : [];
        expect(absences.length).toBeGreaterThan(0);
        expect(new Set(absences.map((a) => `${a.out.side} ${a.out.id}`))).toEqual(new Set([`theirs ${id}`]));
        for (const a of absences) {
          const left = without(base.theirs.pool, id);
          // A unit that can't be filled without him has nobody stepping in.
          const enough = left.players.filter((p) => p.position === "WR").length >= (FORMATIONS[a.unit]!.WR ?? 0);
          const came = enough ? unit(left, FORMATIONS[a.unit]!, a.unit).find((x) => !unit(base.theirs.pool, FORMATIONS[a.unit]!, a.unit).includes(x)) : undefined;
          expect(a.in?.id).toBe(came);
        }
      }
    }
  });

  it("a player who was on no unit changes nothing", () => {
    for (const kind of ["offense", "defense"] as const) {
      const base = inputFor(STATES[0]!, kind);
      const used = new Set([...Object.entries(FORMATIONS), ...Object.entries(PACKAGES)].flatMap(([name, slots]) => unit(base.mine.pool, slots, name)));
      const bench = base.mine.pool.players.find((p) => !used.has(p.id) && p.position !== "K" && p.position !== "P")?.id ?? "";
      expect(bench, "somebody on no formation or package").not.toBe("");
      expect(recommend(every, { ...base, mine: { ...base.mine, unavailable: [bench] } })).toStrictEqual(recommend(every, base));
    }
  });
});

const PLAYBOOK = JSON.parse(readFileSync(join(REPO, "data/plays/config.json"), "utf8")) as DesignChoices["config"];
const PLAYS = Object.values(game.engine.scrimmage.families).flatMap((f) => f.leaves);

/** Two designs for every call there is: an untagged one first in the catalog, then one tagged `tag`. */
function fixture(tag: string): DesignChoices {
  const tags = (on: boolean) => ({ situations: on ? [tag] : [] });
  return {
    config: PLAYBOOK,
    called: {},
    offense: PLAYS.flatMap((concept) => Object.keys(FORMATIONS).flatMap((formation) => [false, true].map((on) => ({ id: `${on ? "tagged" : "plain"}|${formation}|${concept}`, formation, concept, tags: tags(on) })))),
    defense: Object.keys(presetPackage).flatMap((coverage) => [false, true].map((on) => ({ id: `${on ? "tagged" : "plain"}|${coverage}`, coverage, tags: tags(on) }))),
  } as unknown as DesignChoices;
}

const designed = (input: RecommendInput, tag: string): Recommendation => recommend(kit, { ...input, designs: fixture(tag) })!;
const callOf = (o: PlayOption): string => (o.call.side === "defense" ? o.call.call : `${o.call.formation}|${o.call.twoPointPlay ?? o.call.call}`);

describe("D11: play designs", () => {
  const inputs: readonly (readonly [string, RecommendInput])[] = [
    ["offense, 3rd and 1", inputFor(at(40, 3, 1), "offense")],
    ["offense, 4th and 2", inputFor(at(40, 4, 2), "offense")],
    ["defense, 3rd and 1", inputFor(at(40, 3, 1), "defense")],
    ["a try", inputFor(tryAt(2, 400, 1), "try")],
    ["a timeout-only and clock spot", inputFor(at(35, 1, 10, 4, 100, -3), "offense")],
  ];

  it.each(inputs)("%s: each option names a design of its own call, and nothing else about the advice moves", (_name, input) => {
    const bare = recommend(kit, input)!;
    expect(bare.plays.length).toBeGreaterThan(0);
    for (const o of [...bare.plays, ...(bare.decision?.options ?? [])]) expect(o).not.toHaveProperty("design");
    const got = designed(input, "shortYardage");
    for (const o of got.plays) expect(o.design!.split("|").slice(1).join("|")).toBe(callOf(o));
    for (const o of got.decision?.options ?? []) {
      if (o.id === "go" || o.id === "goForTwo") expect(o.design).toBe(got.plays[0]!.design);
      else expect(o).not.toHaveProperty("design");
    }
    const strip = <T extends { design?: string }>(xs: readonly T[]) => xs.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "design")));
    expect({ ...got, plays: strip(got.plays), decision: got.decision === null ? null : { options: strip(got.decision.options) } }).toStrictEqual(bare);
  });

  it.each(["offense", "defense"] as const)("%s: a shortYardage design wins on 3rd and 1 and not on 3rd and 8", (kind) => {
    for (const o of designed(inputFor(at(40, 3, 1), kind), "shortYardage").plays) expect(o.design).toMatch(/^tagged/);
    for (const o of designed(inputFor(at(40, 3, 8), kind), "shortYardage").plays) expect(o.design).toMatch(/^plain/);
  });

  // [tag, a state where the playbook's rule holds, one just past it]
  const TAGS: readonly (readonly [string, GameState, GameState])[] = [
    ["shortYardage", at(40, 2, 3), at(40, 2, 4)],
    ["redZone", at(20, 1, 10), at(21, 1, 10)],
    ["goalLine", at(5, 1, 5), at(6, 1, 6)],
    ["twoMinute", at(40, 1, 10, 2, 120), at(40, 1, 10, 2, 121)],
    ["longYardage", at(40, 2, 11), at(40, 2, 10)],
    ["backedUp", at(90, 1, 10), at(89, 1, 10)],
    ["runClock", at(40, 1, 10, 4, 300, 1), at(40, 1, 10, 4, 301, 1)],
  ];
  it.each(TAGS)("PR1: %s is matched on the playbook's own edge", (tag, inside, outside) => {
    for (const kind of ["offense", "defense"] as const) {
      for (const o of recommend(plain, { ...inputFor(inside, kind), designs: fixture(tag) })!.plays) expect(o.design).toMatch(/^tagged/);
      for (const o of recommend(plain, { ...inputFor(outside, kind), designs: fixture(tag) })!.plays) expect(o.design).toMatch(/^plain/);
    }
  });

  it("a call with no design has none", () => {
    const none = { config: PLAYBOOK, called: {}, offense: [], defense: [] } as DesignChoices;
    for (const kind of ["offense", "defense"] as const) {
      const input = inputFor(at(40, 3, 1), kind);
      expect(recommend(kit, { ...input, designs: none })).toStrictEqual(recommend(kit, input));
    }
  });

});
