// Independent tests of docs/specs/m3-recommendations.md milestone B: B3 to B7. B1 is already covered
// by values.smoke.test.ts and B2 by test/recommend/value-parity.heavy.test.ts.

import { readdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type { Player, Position, TeamPool } from "../../../shared/src/engine";
import type { Situation } from "../../../shared/src/types";
import { loadRecommendData } from "../../../../scripts/recommend/data";
import { onField } from "../../src/engine/players";
import { toSituation } from "../../src/game/situation";
import { leagueFromSeed } from "../../src/loop/league";
import { createEdges, type EdgeInput } from "../../src/recommend/edges";
import { availablePool, lineup } from "../../src/recommend/lineups";
import { createValuer, valueKit } from "../../src/recommend/values";
import { flatTeam, scrimmageState, withRating } from "../support/engine-fixtures";
import { game, teams } from "./support";

const data = loadRecommendData(game);
const rules = game.engine.rules;
const { offense: FORMATIONS, packages: PACKAGES, presetPackage } = game.engine.personnel;
const PRESETS = Object.keys(presetPackage);
const PLAYS = Object.values(game.engine.scrimmage.families).flatMap((f) => f.leaves);
const CALLS = PLAYS.flatMap((play) => Object.keys(FORMATIONS).map((formation) => ({ play, formation })));
const at = (spot: number, down: number, distance: number): Situation => toSituation(scrimmageState(spot, down, distance), rules);
const [home, away] = [teams[0]!.pool, teams[1]!.pool];
const ids = (pool: TeamPool, position: Position): string[] => pool.players.filter((p) => p.position === position).map((p) => p.id);
const fieldIds = (f: ReturnType<typeof onField>): Record<string, string[]> => Object.fromEntries(Object.entries(f).map(([k, ps]) => [k, (ps as readonly Player[]).map((p) => p.id)]));

describe("B3: nobody out, the engine's own unit", () => {
  it("every formation and package, both teams of 20 generated leagues", () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const { pool } of leagueFromSeed(game, seed).teams) {
        for (const team of [{ pool }, { pool, unavailable: [] }]) {
          const mine = availablePool(team);
          for (const [name, slots] of [...Object.entries(FORMATIONS), ...Object.entries(PACKAGES)]) {
            expect(lineup(mine, slots, name), `${seed} ${pool.name} ${name}`).toStrictEqual({ ok: true, field: onField(pool, slots, name) });
          }
        }
      }
    }
  }, 30_000);
});

describe("B4: players out", () => {
  const out = (id: string): TeamPool => availablePool({ pool: home, unavailable: [id] });

  it("without the first WR, shotgun fields the 2nd to 4th in pool order and no other position changes", () => {
    const wr = ids(home, "WR");
    const before = fieldIds(onField(home, FORMATIONS["shotgun"]!, "shotgun"));
    const after = lineup(out(wr[0]!), FORMATIONS["shotgun"]!, "shotgun");
    expect(after.ok).toBe(true);
    if (after.ok) expect(fieldIds(after.field)).toStrictEqual({ ...before, WR: wr.slice(1, 4) });
  });

  const noQb = { pool: home, unavailable: ids(home, "QB") };
  const base: Omit<EdgeInput, "opponent" | "teams"> = { valuer: createValuer(valueKit(game, { standouts: true }), at(40, 2, 7)), observed: [], scouting: 65, data };

  it("without the only QB every formation is cannotFieldUnit, for both sides of the ball, with no throw", () => {
    expect(noQb.unavailable).toHaveLength(1);
    const mine = createEdges({ ...base, teams: { offense: noQb, defense: { pool: away } }, opponent: { side: "defense", style: { blitzLean: 0 } } });
    for (const c of CALLS) expect(mine.offense(c)).toStrictEqual({ ok: false, code: "cannotFieldUnit" });
    for (const [f, slots] of Object.entries(FORMATIONS)) expect(lineup(availablePool(noQb), slots, f)).toStrictEqual({ ok: false, code: "cannotFieldUnit" });
    const theirs = createEdges({ ...base, teams: { offense: noQb, defense: { pool: away } }, opponent: { side: "offense", style: { passLean: 0, fourthDown: 0, tempo: 0 } } });
    for (const p of PRESETS) expect(theirs.defense(p)).toStrictEqual({ ok: false, code: "cannotFieldUnit" });
  });

  it("an id that isn't on the team throws a RangeError naming it", () => {
    const stranger = ids(away, "WR")[0]!;
    for (const id of ["ghost-77", stranger]) {
      const run = (): unknown => createValuer(valueKit(game, { standouts: false }), at(40, 1, 10)).against({ offense: { pool: home, unavailable: [id] }, defense: { pool: away } });
      expect(run).toThrow(RangeError);
      expect(run).toThrow(id);
    }
  });
});

describe("B5: league average and full strength", () => {
  const STATES = [at(25, 1, 10), at(98, 3, 2), at(60, 3, 9), toSituation(scrimmageState(98, 0, 0, { phase: "try", trySpots: { kick: 85, twoPoint: 98 } }), rules)];
  const noEffects = { ...game, engine: { ...game.engine, ratings: { ...game.engine.ratings, effects: [] } } };

  it("league-average lineups give exactly the edge with rating effects and standouts off, for every call pair", () => {
    let nonZero = 0;
    for (const s of STATES) {
      const valuer = createValuer(valueKit(game, { standouts: true }), s);
      const league = valuer.against(null);
      const off = createValuer(valueKit(noEffects, { standouts: false }), s);
      const none = off.against({ offense: { pool: home }, defense: { pool: away } });
      for (const c of CALLS) {
        for (const p of PRESETS) {
          const edge = league.value(c, p) - valuer.baseline(c);
          expect(edge, `${c.play} ${c.formation} ${p}`).toBe(none.value(c, p) - off.baseline(c));
          if (edge !== 0) nonZero++;
        }
      }
    }
    expect(nonZero).toBeGreaterThan(0);
  }, 30_000);

  // Shotgun uses three of the four receivers and the base package two of the four corners.
  const bench = { offense: ids(home, "WR").slice(3), defense: ids(away, "CB").slice(3) };

  it.each([
    ["an empty list", [], []],
    ["a bench receiver out", bench.offense, []],
  ])("lineups equal to full strength (%s): availability is exactly 0", (_name, offenseOut, _defenseOut) => {
    for (const standouts of [false, true]) {
      const e = createEdges({
        valuer: createValuer(valueKit(game, { standouts }), at(40, 2, 7)),
        teams: { offense: { pool: home, unavailable: offenseOut }, defense: { pool: away, unavailable: _defenseOut } },
        opponent: { side: "defense", style: { blitzLean: 0 } },
        observed: [], scouting: 65, data,
      });
      for (const play of PLAYS) {
        const r = e.offense({ play, formation: "shotgun" });
        expect(r.ok && r.contributions.availability, play).toBe(0);
      }
    }
  });

  it("a bench corner out leaves every base-package value as it was", () => {
    expect(bench.defense).toHaveLength(1);
    const valuer = createValuer(valueKit(game, { standouts: true }), at(40, 1, 10));
    const full = valuer.against({ offense: { pool: home }, defense: { pool: away } });
    const less = valuer.against({ offense: { pool: home }, defense: { pool: away, unavailable: bench.defense } });
    const base = PRESETS.filter((p) => presetPackage[p] === "base");
    expect(base.length).toBeGreaterThan(0);
    for (const c of CALLS) for (const p of base) expect(less.value(c, p)).toBe(full.value(c, p));
  });
});

describe("B6: ratings move the edge the way the engine's effects do", () => {
  const offense = flatTeam(game.engine, "A", 65);
  const defense = flatTeam(game.engine, "B", 65);
  const SHOTGUN_PRESETS = PRESETS;
  const values = (standouts: boolean, o: TeamPool, d: TeamPool, play: string): number[] => {
    const on = createValuer(valueKit(game, { standouts }), at(40, 2, 7)).against({ offense: { pool: o }, defense: { pool: d } });
    return SHOTGUN_PRESETS.map((p) => on.value({ play, formation: "shotgun" }, p));
  };
  const reads = (position: Position, rating: string, side: string): boolean =>
    game.engine.ratings.effects.some((e) => e.target.kind === "class" && e.inputs.some((i) => i.side === side && i.position === position && i.rating === rating));

  // [play, side, position, rating, sign of the offense's edge]. 85 stays under the elite threshold.
  it.each([
    ["insideRun", "offense", "OL", "runBlock", 1],
    ["outsideRun", "defense", "DL", "runStop", -1],
    ["shortPass", "offense", "OL", "passBlock", 1],
    ["deepPass", "defense", "DL", "passRush", -1],
  ] as const)("%s: raising the %s %s %s", (play, side, position, rating, sign) => {
    expect(reads(position, rating, side)).toBe(true);
    const o = side === "offense" ? withRating(offense, position, rating, 85) : offense;
    const d = side === "defense" ? withRating(defense, position, rating, 85) : defense;
    for (const standouts of [false, true]) {
      const before = values(standouts, offense, defense, play);
      values(standouts, o, d, play).forEach((v, i) => expect(sign * (v - before[i]!), SHOTGUN_PRESETS[i]).toBeGreaterThan(0));
    }
  });

  it.each([
    ["insideRun", "offense", "WR", "speed"],
    ["insideRun", "offense", "QB", "throwPower"],
    ["insideRun", "offense", "OL", "passBlock"],
    ["insideRun", "defense", "DL", "passRush"],
    ["shortPass", "offense", "OL", "runBlock"],
    ["shortPass", "offense", "QB", "throwPower"],
    ["shortPass", "defense", "DL", "runStop"],
  ] as const)("%s: a rating nothing reads for the call (%s %s %s) changes nothing", (play, side, position, rating) => {
    const o = side === "offense" ? withRating(offense, position, rating, 99) : offense;
    const d = side === "defense" ? withRating(defense, position, rating, 99) : defense;
    expect([o, d]).not.toStrictEqual([offense, defense]);
    for (const standouts of [false, true]) expect(values(standouts, o, d, play)).toStrictEqual(values(standouts, offense, defense, play));
  });
});

/** The names of `banned` types reachable from the parameters of any function in `files`. */
function bannedParameters(files: readonly string[], extra: Record<string, string> = {}): string[] {
  const simDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(join(simDir, "tsconfig.json"), (p) => ts.sys.readFile(p)).config, ts.sys, simDir);
  const host = ts.createCompilerHost(parsed.options);
  const { readFile, fileExists, getSourceFile } = host;
  host.readFile = (p) => extra[p] ?? readFile.call(host, p);
  host.fileExists = (p) => p in extra || fileExists.call(host, p);
  host.getSourceFile = (p, lang, ...rest) => (p in extra ? ts.createSourceFile(p, extra[p]!, lang) : getSourceFile.call(host, p, lang, ...rest));
  const program = ts.createProgram([...files, ...Object.keys(extra)], parsed.options, host);
  const checker = program.getTypeChecker();
  const banned = new Set(["Rng", "CoachPolicies"]);
  const found: string[] = [];

  const reaches = (type: ts.Type, seen: Set<ts.Type>): string | null => {
    if (seen.has(type)) return null;
    seen.add(type);
    for (const s of [type.aliasSymbol, type.getSymbol()]) if (s !== undefined && banned.has(s.name)) return s.name;
    const inner: ts.Type[] = [...(type.aliasTypeArguments ?? [])];
    if (type.isUnionOrIntersection()) inner.push(...type.types);
    if ((type.flags & ts.TypeFlags.Object) !== 0) inner.push(...checker.getTypeArguments(type as ts.TypeReference));
    const declared = type.getSymbol()?.declarations ?? [];
    // The standard library's own members hold none of ours; its type arguments are followed above.
    if (!declared.some((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))) {
      for (const p of type.getProperties()) inner.push(checker.getTypeOfSymbol(p));
      for (const sig of type.getCallSignatures()) inner.push(...sig.getParameters().map((p) => checker.getTypeOfSymbol(p)));
      const index = type.getStringIndexType() ?? type.getNumberIndexType();
      if (index !== undefined) inner.push(index);
    }
    for (const t of inner) {
      const hit = reaches(t, seen);
      if (hit !== null) return hit;
    }
    return null;
  };

  for (const file of [...files, ...Object.keys(extra)]) {
    const source = program.getSourceFile(file)!;
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) {
        for (const p of node.parameters) {
          const hit = reaches(checker.getTypeAtLocation(p), new Set());
          if (hit !== null) found.push(`${file.slice(simDir.length + 1)}: ${p.getText(source)} reaches ${hit}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

describe("B7: the recommender can't be handed the game Rng or a coach", () => {
  const src = resolve(dirname(fileURLToPath(import.meta.url)), "../../src");
  const files = readdirSync(join(src, "recommend")).filter((f) => f.endsWith(".ts")).map((f) => join(src, "recommend", f));

  it("no parameter of any function in src/recommend reaches Rng or CoachPolicies", () => {
    // Milestone D's stream constructor is the one exception the spec allows; it takes numbers.
    expect(files.length).toBeGreaterThanOrEqual(7);
    expect(bannedParameters(files)).toEqual([]);
  }, 30_000);

  it("the check sees them when they are there, plain or nested", () => {
    // TypeScript names files with forward slashes on every OS.
    const bad = join(src, "recommend", "zz-bad-fixture.ts").split(sep).join("/");
    const text = `import type { Rng } from "../rng";
      import type { CoachPolicies } from "../loop/play";
      export const a = (rng: Rng): void => void rng;
      export const b = (x: { readonly coaches: readonly CoachPolicies[] }): void => void x;
      export interface C { d(make: () => number, opts?: { seed: Rng | null }): void }`;
    const found = bannedParameters([], { [bad]: text });
    expect(found).toHaveLength(3);
  }, 30_000);
});
