// M4 season stats with M5's rosters on (docs/specs/m4-season-stats.md, docs/specs/m5-rosters-systems.md):
// rotation, injuries and training change who plays, not what is counted. Every game of one season is
// compared, one at a time, with the separate counter in season-stats-support.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState } from "../../../shared/src/franchise";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { aiProjectPick, createFranchise, moveUpDepth, runDraft, setAutoDraft, setProject, simFranchiseGame, stampBuild, teamDepth } from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import { playerBoxScore } from "../../src/loop/player-box";
import { countGames, storedForm, firstMen, starters, stillOut, type SeenGame } from "./season-stats-support";
import { BUILD_A, load } from "./spec-save-support";
import { value } from "./spec-support";

const spy = vi.hoisted(() => ({ games: [] as SeenGame[] }));
vi.mock("../../src/franchise/loop", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/franchise/loop")>();
  return {
    ...actual,
    playFranchiseGame: (state: FranchiseState, d: FranchiseData, setup: GameSetup, kit: GameKit): GameRecord => {
      const record = actual.playFranchiseGame(state, d, setup, kit);
      spy.games.push({ setup, record, state });
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

const data = loadFranchise();
const USER = "T04";
interface Step {
  readonly before: FranchiseState;
  readonly after: FranchiseState;
  readonly seen: SeenGame;
}
const steps: Step[] = [];
let end: FranchiseState;

beforeAll(() => {
  let s = value(createFranchise(data, { seed: 9510, userTeam: USER, standouts: true, roster: { depth: true, rotation: true, injuries: true }, training: true }));
  s = value(runDraft(value(setAutoDraft(s, true)), data)).state;
  s = value(setProject(s, data, aiProjectPick(s, data, USER)?.playerId ?? null));
  // The user starts his second quarterback.
  s = value(moveUpDepth(s, data, "QB", teamDepth(s, data, USER).QB.order[1] as string));
  for (const g of s.season.schedule) {
    const after = value(simFranchiseGame(s, data, g.id)).state;
    steps.push({ before: s, after, seen: spy.games.at(-1) as SeenGame });
    s = after;
  }
  end = s;
});

const startsOf = (s: FranchiseState, id: string): number => s.lines?.[id]?.starts ?? 0;

describe("rotation, injuries and training on", () => {
  it("every game is played once, and the season is the sum of its games", () => {
    expect(end.phase).toBe("playoffs");
    expect(spy.games).toHaveLength(272);
    const want = Object.fromEntries([...countGames(spy.games, data)].map(([id, c]) => [id, storedForm(c)]));
    expect(end.lines).toEqual(want);
  });

  it("11 men start on each side of the ball in every game, each once, and none who is out injured", () => {
    let passedOver = 0;
    for (const { before, after, seen } of steps) {
      const started = Object.keys(after.lines ?? {}).filter((id) => startsOf(after, id) !== startsOf(before, id));
      expect(started).toHaveLength(44);
      expect(started.every((id) => startsOf(after, id) === startsOf(before, id) + 1)).toBe(true);
      const want: string[] = [];
      for (const side of ["home", "away"] as const) {
        const { players } = seen.setup[side].pool;
        const { offense, defense } = starters(seen.record, side);
        const positions = (ids: readonly string[]): string[] => ids.map((id) => players.find((p) => p.id === id)?.position ?? "not on the team");
        expect(new Set(offense).size).toBe(11);
        expect(new Set(defense).size).toBe(11);
        expect(positions(offense).every((p) => ["QB", "RB", "WR", "TE", "OL"].includes(p))).toBe(true);
        expect(positions(defense).every((p) => ["DL", "LB", "CB", "S"].includes(p))).toBe(true);
        want.push(...offense, ...defense);
        // A man who is out starts only when his team is too short at the position to do without him.
        for (const position of new Set(players.map((p) => p.position))) {
          const men = [...offense, ...defense].filter((id) => players.find((p) => p.id === id)?.position === position);
          const all = players.filter((p) => p.position === position).length;
          const healthy = firstMen(seen.setup[side], position, all, before).filter((id) => stillOut(before, id) === 0);
          expect(men.filter((id) => stillOut(before, id) > 0)).toHaveLength(Math.max(0, men.length - healthy.length));
        }
        const first = players.find((p) => p.position === "QB")?.id as string;
        if (stillOut(before, first) > 0 && !offense.includes(first)) passedOver++;
      }
      expect(started.sort()).toEqual(want.sort());
    }
    // Injuries did move starts: some first quarterbacks did not start.
    expect(passedOver).toBeGreaterThan(0);
  });

  it("the user's own depth order decides his starts", () => {
    const qb = teamDepth(end, data, USER).QB.order[0] as string;
    expect(startsOf(end, qb)).toBeGreaterThan(0);
    const first = steps.find(({ seen }) => [seen.setup.home, seen.setup.away].some((x) => x.pool.players.some((p) => p.id === qb))) as Step;
    expect(startsOf(first.after, qb)).toBe(1);
  });

  it("a quarterback hurt in the game keeps the start and his own numbers; the man who came in has his own and no start", () => {
    let seenSubs = 0;
    for (const { before, after, seen } of steps) {
      const { players } = playerBoxScore(seen.record, data.game.engine.rules);
      for (const side of ["home", "away"] as const) {
        const [starter] = firstMen(seen.setup[side], "QB", 1, before);
        expect(starters(seen.record, side).offense).toContain(starter);
        const others = seen.setup[side].pool.players.filter((p) => p.position === "QB" && p.id !== starter && (players[p.id]?.passing?.attempts ?? 0) > 0);
        for (const sub of others) {
          seenSubs++;
          const threw = (s: FranchiseState, id: string): number => s.lines?.[id]?.totals[0]?.[1] ?? 0;
          expect(startsOf(after, sub.id)).toBe(startsOf(before, sub.id));
          expect(startsOf(after, starter as string)).toBe(startsOf(before, starter as string) + 1);
          expect(threw(after, sub.id) - threw(before, sub.id)).toBe(players[sub.id]?.passing?.attempts);
          expect(threw(after, starter as string) - threw(before, starter as string)).toBe(players[starter as string]?.passing?.attempts ?? 0);
        }
      }
    }
    expect(seenSubs).toBeGreaterThan(0);
  });

  it("the carries are shared, and players' totals still add up to the team boxes", () => {
    for (const { id: team } of end.teams) {
      const mine = (end.rosters[team] ?? []).map((p) => end.lines?.[p]?.totals ?? []);
      const sum = (group: number, column: number): number => mine.reduce((n, t) => n + (t[group]?.[column] ?? 0), 0);
      const box = end.season.results.flatMap((r) => (r.home === team ? [r.box.home] : r.away === team ? [r.box.away] : []));
      expect(sum(1, 0), team).toBe(box.reduce((n, b) => n + b.rushAttempts, 0));
      expect(sum(1, 1), team).toBe(box.reduce((n, b) => n + b.rushYards, 0));
      expect(sum(0, 2), team).toBe(box.reduce((n, b) => n + b.passYards, 0));
      expect(sum(2, 2), team).toBe(sum(0, 2));
      const backs = (end.rosters[team] ?? []).filter((p) => end.players.find((x) => x.id === p)?.position === "RB" && (end.lines?.[p]?.totals[1]?.[0] ?? 0) > 20);
      expect(backs.length, team).toBeGreaterThan(1);
    }
  });

  it("the save loads as it was, part-way through and at the end", () => {
    for (const s of [steps[40]?.after as FranchiseState, end]) {
      const stamped = stampBuild(s, data, BUILD_A);
      expect(load(stamped, data, BUILD_A).state).toEqual(stamped);
    }
  });
});
