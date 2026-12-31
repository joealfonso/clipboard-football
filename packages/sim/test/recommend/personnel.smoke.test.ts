// Engineer's tests for M3 recommendations: the personnel rows and the words for them, the entry for a
// standout kind with nobody to stand out included (the D5 and D7 amendment of 2026-12-26).

import { describe, expect, it } from "vitest";
import { loadRecommendData, readRecommendJson } from "../../../../scripts/recommend/data";
import type { Player, TeamPool } from "../../../shared/src/engine";
import { parseReasons } from "../../../shared/src/recommend-schema";
import { leagueMeans } from "../../src/engine/effects";
import { toSituation } from "../../src/game/situation";
import { personnelRows, rowText } from "../../src/recommend/personnel";
import { renderReason } from "../../src/recommend/reasons";
import { createValuer, valueKit } from "../../src/recommend/values";
import { scrimmageState } from "../support/engine-fixtures";
import { game, teams } from "./support";

const { reasons } = loadRecommendData(game);
const matchup = { offense: { pool: teams[4]!.pool }, defense: { pool: teams[5]!.pool } };
const means = leagueMeans(game.engine.distributions);
const average = (pool: TeamPool): TeamPool => ({
  ...pool,
  players: pool.players.map((p) => ({ ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map((r) => [r, means[p.position]![r]!])) as Player["ratings"], skills: Object.fromEntries(Object.keys(p.skills).map((r) => [r, means[p.position]![r]!])) })),
});
const CALLS = [
  { play: "insideRun", formation: "heavy" },
  { play: "deepPass", formation: "empty" },
  { play: "screenPass", formation: "shotgun" },
];
const PRESETS = ["goalLine", "nickelCover3", "dimeCover0Blitz"];

describe("personnel rows", () => {
  it.each([false, true])("the rows of a pair add up to what the players are worth there (standouts %s)", (standouts) => {
    const valuer = createValuer(valueKit(game, { standouts }), toSituation(scrimmageState(55, 2, 7), game.engine.rules));
    const on = valuer.against(matchup);
    const off = valuer.against(null);
    for (const call of CALLS) {
      for (const preset of PRESETS) {
        const gain = on.value(call, preset) - off.value(call, preset);
        for (const [advised, sign] of [["offense", 1], ["defense", -1]] as const) {
          const rows = personnelRows(valuer, on, call, preset, advised);
          expect(rows.length).toBeGreaterThan(0);
          expect(rows.reduce((a, r) => a + r.points, 0)).toBeCloseTo(sign * gain, 12);
        }
      }
    }
  });

  it("standouts on, nobody above average: only entries that name nobody, each with its own words", () => {
    const flat = { offense: { pool: average(matchup.offense.pool) }, defense: { pool: average(matchup.defense.pool) } };
    const s = toSituation(scrimmageState(40, 1, 10), game.engine.rules);
    const on = createValuer(valueKit(game, { standouts: true }), s);
    const seen = new Set<string>();
    for (const call of CALLS) {
      for (const row of personnelRows(on, on.against(flat), call, "nickelCover3", "offense")) {
        expect(row.kind).toBe("noStandout");
        const text = rowText(row, reasons.words)!;
        expect(text.template).toBe(`personnel.none.${row.id}`);
        expect(JSON.stringify([row, text])).not.toContain(matchup.offense.pool.name);
        expect(Object.values(text.parts).some((p) => p.type === "player" || p.type === "rating")).toBe(false);
        seen.add(renderReason(text, reasons));
      }
    }
    expect(seen).toContain("Nobody on your side is a big-play threat.");
    expect(seen).toContain("Nobody on their side is a standout pass rusher.");
    expect(seen).toContain("Nobody on your side has a standout deep arm.");
    // Standouts off: average players change nothing at all.
    const off = createValuer(valueKit(game, { standouts: false }), s);
    for (const call of CALLS) expect(personnelRows(off, off.against(flat), call, "nickelCover3", "offense")).toEqual([]);
  });

  it("a star quarterback's row is the offense's, on a deep pass only (docs/specs/m5-qb-star-play.md)", () => {
    const pool = average(matchup.offense.pool);
    const qb = pool.players.findIndex((p) => p.position === "QB");
    const players = pool.players.map((p, i) => (i === qb ? { ...p, skills: { ...p.skills, accuracy: 94 } } : p));
    const valuer = createValuer(valueKit(game, { standouts: true }), toSituation(scrimmageState(40, 1, 10), game.engine.rules));
    const on = valuer.against({ offense: { pool: { ...pool, players } }, defense: { pool: average(matchup.defense.pool) } });
    const rowOf = (play: string, advised: "offense" | "defense") => personnelRows(valuer, on, { play, formation: "shotgun" }, "nickelCover3", advised).find((r) => r.id === "deepBall");
    expect(rowOf("deepPass", "offense")).toMatchObject({ kind: "standout", players: [{ side: "mine", position: "QB", rating: "accuracy", value: 94 }] });
    expect(rowOf("deepPass", "defense")).toMatchObject({ kind: "standout", players: [{ side: "theirs", position: "QB" }] });
    expect(rowOf("screenPass", "offense")).toBeUndefined();
  });

  it("a player who is out is never named", () => {
    const valuer = createValuer(valueKit(game, { standouts: true }), toSituation(scrimmageState(55, 2, 7), game.engine.rules));
    const all = [...matchup.offense.pool.players, ...matchup.defense.pool.players].map((p) => p.id);
    for (const row of personnelRows(valuer, valuer.against(matchup), CALLS[1]!, "nickelCover3", "defense", new Set(all))) {
      expect(JSON.stringify(rowText(row, reasons.words))).not.toMatch(/"type":"(player|rating)"/);
    }
  });

  it("the words file: a placeholder a template is never given, or a missing rating word, is refused", () => {
    const raw = readRecommendJson("reasons") as { templates: Record<string, string>; words: { ratings: Record<string, string> } };
    expect(() => parseReasons({ ...raw, templates: { ...raw.templates, "personnel.weakSpot": "{leader}" } }, game.engine)).toThrow(/leader/);
    const ratings = Object.fromEntries(Object.entries(raw.words.ratings).filter(([r]) => r !== "speed"));
    expect(() => parseReasons({ ...raw, words: { ...raw.words, ratings } }, game.engine)).toThrow(/speed/);
    expect(() => renderReason({ template: "personnel.weakSpot", parts: {} }, reasons)).toThrow(/weak/);
  });
});
