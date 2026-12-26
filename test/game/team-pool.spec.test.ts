// docs/specs/m4-fixed-team-colors.md, milestone A: the pool is 32 names (A1), and for the same seeds
// games and franchises are what they were apart from the team names (A2). The "before" side is the
// data tree with the 36-name list (the app tests' frozen copy of it), played by the same code.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_TEAM_NAMES } from "../../packages/app/test/sample-team-names";
import { leagueTeams } from "../../packages/sim/src/franchise/league";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { draftFranchise, playPlayoffs, playRegularSeason } from "../../scripts/franchise/season";
import { loadFranchise } from "../../scripts/franchise/data";
import { GAME_FILES, loadGameData, REPO } from "../../scripts/game/data";

interface Name {
  readonly place: string;
  readonly nickname: string;
}
const read = <T>(f: string): T => JSON.parse(readFileSync(join(REPO, f), "utf8")) as T;
const now = read<{ teams: Name[] }>("data/teams/names.json").teams;
const before: readonly Name[] = SAMPLE_TEAM_NAMES.teams;

const REMOVED = ["Prairie Rock Thunderbirds", "Calder Plains Mustangs", "Ashgrove Grizzlies", "Summit Reach Avalanche"];
const full = (t: Name): string => `${t.place} ${t.nickname}`;

describe("A1: the pool is 32 names", () => {
  it("is the old 36 without the four removed teams, in the same order", () => {
    expect(before).toHaveLength(36);
    expect(now).toHaveLength(32);
    expect(now.map(full)).toEqual(before.map(full).filter((n) => !REMOVED.includes(n)));
  });

  it("codes.json codes exactly those 32 nicknames, each with its own code", () => {
    const codes = read<{ codes: Record<string, string> }>("data/teams/codes.json").codes;
    expect(Object.keys(codes).sort()).toEqual(now.map((t) => t.nickname).sort());
    expect(new Set(Object.values(codes)).size).toBe(32);
  });
});

/** Old names to new at the same league index, in one pass: full names anywhere, place and nickname only as whole fields (player surnames reuse place words). */
function renamer(pairs: readonly (readonly [Name, Name])[]): (v: unknown) => unknown {
  const m = new Map<string, string>();
  for (const [o, n] of pairs) {
    m.set(full(o), full(n));
    m.set(`"place":"${o.place}"`, `"place":"${n.place}"`);
    m.set(`"nickname":"${o.nickname}"`, `"nickname":"${n.nickname}"`);
  }
  const re = new RegExp([...m.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  return (v) => JSON.parse(JSON.stringify(v).replace(re, (s) => m.get(s) as string)) as unknown;
}

/** Without the names.json hash, and without a stored game's record digest, which is taken over the names and that hash. */
const comparable = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (k, x: unknown) => (k === GAME_FILES.teamNames || k === "digest" ? undefined : x))) as unknown;

const oldData = loadGameData({ override: { [GAME_FILES.teamNames]: SAMPLE_TEAM_NAMES } });
const newData = loadGameData();

describe("A2: only the team names change", () => {
  it("exhibition games: same outcomes, the old name mapped to the new one at the same league index (ids included)", { timeout: 300_000 }, () => {
    let renamed = 0;
    for (const leagueSeed of [2026, 7]) {
      const a = leagueFromSeed(oldData, leagueSeed);
      const b = leagueFromSeed(newData, leagueSeed);
      // The same draws: the generator that gives the game seeds is where it was.
      expect(a.teams).toHaveLength(b.teams.length);
      const split = (name: string, list: readonly Name[]): Name => list.find((t) => full(t) === name) as Name;
      const map = renamer(a.teams.map((t, i) => [split(t.name, before), split((b.teams[i] as { name: string }).name, now)] as const));
      renamed += a.teams.filter((t, i) => t.name !== b.teams[i]?.name).length;
      expect(comparable(map(a.teams))).toEqual(comparable(b.teams));
      for (let k = 0; k < 6; k++) {
        const [sa, sb] = [Math.floor(a.seeds.nextFloat() * 1e6), Math.floor(b.seeds.nextFloat() * 1e6)];
        expect(sb).toBe(sa);
        const rec = (data: typeof newData, teams: typeof a.teams) => playGame(setupGame(teams, leagueSeed, sa, () => averageCoachFor(data)), prepareGame(data), Rng.fromSeed(sa));
        expect(comparable(map(rec(oldData, a.teams)))).toEqual(comparable(rec(newData, b.teams)));
      }
    }
    // Most ids get another name, or the comparison above shows nothing.
    expect(renamed).toBeGreaterThan(20);
  });

  it("a franchise: drafted and finished states are the same apart from team names", { timeout: 600_000 }, () => {
    const oldFr = loadFranchise({}, oldData);
    const newFr = loadFranchise({}, newData);
    for (const seed of [1, 77]) {
      const a = leagueTeams(oldFr, seed);
      const b = leagueTeams(newFr, seed);
      if (!a.ok || !b.ok) throw new Error("no league");
      const map = renamer(a.value.map((t, i) => [t, b.value[i] as Name] as const));
      const da = draftFranchise(oldFr, seed);
      const db = draftFranchise(newFr, seed);
      expect(comparable(map(da))).toEqual(comparable(db));
      expect(comparable(map(playPlayoffs(playRegularSeason(da, oldFr), oldFr)))).toEqual(comparable(playPlayoffs(playRegularSeason(db, newFr), newFr)));
    }
  });
});
