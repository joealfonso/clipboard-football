// M4 season stats, S1 (docs/specs/m4-season-stats.md): S1.2 and S1.4 to S1.8 at the sim's API. S1.1,
// with a played game and one on Auto, is packages/app/test/season-stats.test.ts; S1.3 is the soak's
// digests (test/franchise/i-season.test.ts); S1.9 is test/franchise/spec-save.heavy.test.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, StoredSeasonLine } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { openWeek, proposeTrade, restoreFranchise, simFranchiseGame, simFranchiseTo, simFranchiseWeek, stampBuild } from "../../src/franchise";
import { addSeasonLines } from "../../src/franchise/season-stats";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import type { Rng } from "../../src/rng";
import { beforeStats, expectedLines } from "./season-stats-support";
import type { SeenGame } from "./season-stats-support";
import { acceptedOffer, BUILD_A, load } from "./spec-save-support";
import { shippedData, value } from "./spec-support";
import { allAiDraft } from "./support";

const spy = vi.hoisted(() => ({ games: [] as SeenGame[] }));
vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      const record = actual.playGame(setup, kit, rng);
      spy.games.push({ setup, record });
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

const data = shippedData();
const WEEKS = data.schedule.weeks;
/** weeks[w]: the state with week w open; weeks[WEEKS + 1]: the playoffs open. seen[w]: the games of week w. */
const weeks: FranchiseState[] = [];
const seen: SeenGame[][] = [];

const week = (s: FranchiseState): FranchiseState => value(simFranchiseWeek(s, data, { includeUser: true })).state;
/** Runs `f`, with the games it played. */
function watching<T>(f: () => T): { readonly out: T; readonly games: SeenGame[] } {
  spy.games = [];
  const out = f();
  return { out, games: spy.games };
}

beforeAll(() => {
  let s = allAiDraft(data, 9101);
  for (let w = 1; w <= WEEKS; w++) {
    weeks[w] = s;
    const played = watching(() => week(s));
    seen[w] = played.games;
    s = played.out;
  }
  weeks[WEEKS + 1] = s;
});

const at = (w: number): FranchiseState => weeks[w] as FranchiseState;
const lineOf = (s: FranchiseState, id: string): StoredSeasonLine => (s.lines as Record<string, StoredSeasonLine>)[id] as StoredSeasonLine;

describe("S1.1 headless and S1.2: a season's totals, and the playoffs", () => {
  it("every simmed week adds up to the separate counter, in players order, with no linesFrom", () => {
    expect(at(1).lines).toBeUndefined();
    for (const w of [2, 6, WEEKS + 1]) {
      const s = at(w);
      expect(s.lines, `week ${w}`).toEqual(expectedLines(seen.slice(1, w).flat(), data));
      expect(s.linesFrom).toBeUndefined();
      const kept = new Set(Object.keys(s.lines ?? {}));
      expect(Object.keys(s.lines ?? {})).toEqual(s.players.map((p) => p.id).filter((id) => kept.has(id)));
    }
    // 11 men a side start every game, linemen with no stat included, and no kicker or punter does.
    const starts = Object.values(at(WEEKS + 1).lines ?? {}).reduce((n, l) => n + l.starts, 0);
    expect(starts).toBe(22 * 2 * 272);
    const kickers = at(1).players.filter((p) => p.position === "K" || p.position === "P").map((p) => at(WEEKS + 1).lines?.[p.id]?.starts ?? 0);
    expect(Math.max(...kickers)).toBe(0);
    expect(Object.values(at(WEEKS + 1).lines ?? {}).some((l) => l.starts > 0 && l.totals.length === 0)).toBe(true);
  });

  it("the playoffs leave lines byte-identical", () => {
    const end = value(simFranchiseTo(at(WEEKS + 1), data, WEEKS + data.playoffs.rounds.length + 2)).state;
    expect(end.phase).toBe("complete");
    expect(JSON.stringify(end.lines)).toBe(JSON.stringify(at(WEEKS + 1).lines));
    expect(end.linesFrom).toBeUndefined();
  });
});

describe("S1.4: the order of a week's games and saves between them change no byte", () => {
  it.each([
    ["the season's first week", 1, false],
    ["a later week", 4, false],
    ["the first week counted in an old franchise", 4, true],
  ] as const)("%s", (_name, w, old) => {
    const start = old ? beforeStats(at(w)) : at(w);
    const ids = start.season.schedule.filter((g) => g.week === w).map((g) => g.id);
    const middle = [...ids.slice(5), ...ids.slice(0, 5)];
    const play = (order: readonly string[], between: (s: FranchiseState) => FranchiseState = (s) => s): string => {
      let s = start;
      for (const id of order) s = between(value(simFranchiseGame(s, data, id)).state);
      return JSON.stringify(stampBuild(s, data, BUILD_A));
    };
    const want = play(ids);
    expect(play([...ids].reverse())).toBe(want);
    expect(play(middle)).toBe(want);
    // As the app saves: stamped with the build, written, read and checked, after every game.
    expect(play(middle, (s) => load(stampBuild(s, data, BUILD_A), data, BUILD_A).state)).toBe(want);
  });
});

describe("S1.5: trades", () => {
  it("a traded player keeps one total across both teams", () => {
    const start = at(3);
    const offer = acceptedOffer(start, data);
    const traded = proposeTrade(start, data, offer).state;
    expect(traded.lines).toBe(start.lines);
    const { out, games } = watching(() => value(simFranchiseTo(traded, data, 7)).state);
    expect(out.lines).toEqual(expectedLines([...seen.slice(1, 3).flat(), ...games], data));
    const given = offer.give[0] as string;
    expect(out.rosters[offer.partner]).toContain(given);
    expect(lineOf(out, given).starts).toBeGreaterThanOrEqual(lineOf(start, given).starts);
    expect(load(out, data, BUILD_A).state).toEqual(out);
  });

  it("starts an older build counted, 33 a team, load as they are, and new games add to them", () => {
    const s = at(6);
    // The older count, at its most: every man on a roster has started every week so far.
    const older = Object.fromEntries(s.players.map((p) => [p.id, { starts: 5, totals: s.lines?.[p.id]?.totals ?? [] }]));
    const loaded = load({ ...s, lines: older }, data, BUILD_A).state;
    expect(loaded.lines).toEqual(older);
    const after = week(loaded);
    const added = Object.keys(older).map((id) => lineOf(after, id).starts - 5);
    expect(added.every((n) => n === 0 || n === 1)).toBe(true);
    expect(added.reduce((n, x) => n + x, 0)).toBe(22 * (seen[6] as SeenGame[]).length * 2);
  });

  it("18 starts in 18 weeks loads, 19 does not", () => {
    const s = at(WEEKS + 1);
    const id = Object.keys(s.lines ?? {})[0] as string;
    const withStarts = (starts: number): FranchiseState => ({ ...s, lines: { ...s.lines, [id]: { ...lineOf(s, id), starts } } });
    expect(load(withStarts(18), data, BUILD_A).state.lines?.[id]?.starts).toBe(18);
    expect(refusal(withStarts(19))).toMatch(/19 starts in 18 counted weeks/);
  });
});

/** Why a save is refused at either step of loading, or null. */
function refusal(s: unknown): string | null {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
  if (!parsed.ok) return `${parsed.reason}: ${parsed.message}`;
  const r = restoreFranchise(parsed.state, data, BUILD_A);
  if (r.ok) return null;
  return r.error.code === "badSave" ? r.error.reason : JSON.stringify(r.error);
}

describe("S1.6: a franchise from before stats were kept", () => {
  /** Loads the old save, checks loading changed nothing and played nothing, then plays on to `to`. */
  function playOn(old: FranchiseState, to: number): { readonly out: FranchiseState; readonly games: SeenGame[] } {
    const text = JSON.stringify(old);
    const { out: loaded, games: replayed } = watching(() => load(old, data, BUILD_A).state);
    expect(JSON.stringify(loaded)).toBe(text);
    expect(replayed).toEqual([]);
    const before = old.season.results.length + old.season.playoffs.results.length;
    const r = watching(() => value(simFranchiseTo(loaded, data, to)).state);
    // Only the games not yet final were played.
    expect(r.games).toHaveLength(r.out.season.results.length + r.out.season.playoffs.results.length - before);
    return r;
  }
  const partway = (w: number): FranchiseState => {
    let s = at(w);
    for (const g of s.season.schedule.filter((x) => x.week === w).slice(0, 3)) s = value(simFranchiseGame(s, data, g.id)).state;
    return beforeStats(s);
  };
  const inWeek = (games: readonly SeenGame[], s: FranchiseState, from: number): SeenGame[] => {
    const weekOf = new Map(s.season.results.map((r) => [r.seed, r.week]));
    return games.filter((g) => (weekOf.get(g.record.seed) as number) >= from);
  };

  it("in week 1 with no final game: the whole season, no linesFrom", () => {
    const { out, games } = playOn(beforeStats(at(1)), 3);
    expect(out.lines).toEqual(expectedLines(games, data));
    expect("linesFrom" in out).toBe(false);
  });

  it("at the start of a week: from that week", () => {
    const { out, games } = playOn(beforeStats(at(6)), 8);
    expect(out.linesFrom).toBe(6);
    expect(out.lines).toEqual(expectedLines(games, data));
  });

  it.each([1, 6])("partway through week %i: from the next week, the open week never half counted", (w) => {
    const old = partway(w);
    const { out, games } = playOn(old, w + 3);
    expect(out.linesFrom).toBe(w + 1);
    expect(out.lines).toEqual(expectedLines(inWeek(games, out, w + 1), data));
    // Set by the first game that becomes final, though it isn't counted.
    const open = openWeek(old) as number;
    const next = old.season.schedule.find((g) => g.week === open && !old.season.results.some((r) => r.gameId === g.id)) as { id: string };
    const one = value(simFranchiseGame(old, data, next.id)).state;
    expect(one).toMatchObject({ linesFrom: w + 1, lines: {} });
    expect(load(one, data, BUILD_A).state).toEqual(one);
  });

  it("partway through the last week: no stats, linesFrom one past it, and it still loads", () => {
    const { out } = playOn(partway(WEEKS), WEEKS + 1);
    expect(out.phase).toBe("playoffs");
    expect(out.linesFrom).toBe(WEEKS + 1);
    expect(out.lines).toEqual({});
    expect(load(out, data, BUILD_A).state).toEqual(out);
  });

  it("in the playoffs, or complete: neither field is ever set", () => {
    const { out } = playOn(beforeStats(at(WEEKS + 1)), WEEKS + data.playoffs.rounds.length + 2);
    expect(out.phase).toBe("complete");
    expect("lines" in out || "linesFrom" in out).toBe(false);
    expect(JSON.stringify(load(out, data, BUILD_A).state)).toBe(JSON.stringify(out));
  });
});

describe("S1.7: damaged stats are refused with a reason", () => {
  const passer = (): string => Object.entries(at(6).lines ?? {}).find(([, l]) => (l.totals[0]?.length ?? 0) > 0)?.[0] as string;
  const edit = (change: (raw: { lines: Record<string, { starts: unknown; totals: unknown[] }>; linesFrom?: unknown }) => void): unknown => {
    const raw = JSON.parse(JSON.stringify(at(6))) as Parameters<typeof change>[0];
    change(raw);
    return raw;
  };
  const line = (raw: { lines: Record<string, { starts: unknown; totals: unknown[] }> }): { starts: unknown; totals: unknown[] } => raw.lines[passer()] as { starts: unknown; totals: unknown[] };

  it("the save itself loads, and yards and long may be below 0", () => {
    expect(refusal(at(6))).toBeNull();
    expect(refusal(edit((r) => (line(r).totals = [[0, 1, -7, 0, 0, 1, -2], [1, -3, 0, -3], [1, 1, -4, 0, -4]])))).toBeNull();
  });

  it.each<[string, RegExp, Parameters<typeof edit>[0]]>([
    ["an unknown player", /unknown player P9999/, (r) => (r.lines["P9999"] = { starts: 1, totals: [] })],
    ["a group one column short", /passing has 6 columns/, (r) => (line(r).totals = [[1, 2, 3, 4, 5, 6]])],
    ["a group one column long", /rushing has 5 columns/, (r) => (line(r).totals = [[], [1, 2, 0, 2, 0]])],
    ["a seventh group", /totals/, (r) => (line(r).totals = [[], [], [], [], [], [], []])],
    ["a negative count", /passing attempts is -1/, (r) => (line(r).totals = [[0, -1, 0, 0, 0, 0, 0]])],
    ["a negative kick count", /kicking extraPointsMade is -1/, (r) => (line(r).totals = [[], [], [], [], [0, 0, 0, -1, 0]])],
    ["a fraction", /totals/, (r) => (line(r).totals = [[1, 2, 3.5, 0, 0, 0, 0]])],
    ["negative starts", /starts/, (r) => (line(r).starts = -1)],
    ["more starts than weeks played", /6 starts in 5 counted weeks/, (r) => (line(r).starts = 6)],
    ["linesFrom two past the last week", /counted from week 20 of a 18-week season/, (r) => Object.assign(r, { lines: {}, linesFrom: 20 })],
    ["linesFrom with no lines", /counted from week 3/, (r) => {
      Reflect.deleteProperty(r, "lines");
      r.linesFrom = 3;
    }],
    ["linesFrom 0", /linesFrom/, (r) => (r.linesFrom = 0)],
    ["an extra key in a line", /damaged/, (r) => Object.assign(line(r), { games: 3 })],
  ])("%s", (_name, why, change) => {
    expect(refusal(edit(change))).toMatch(why);
  });

  it("an older franchise's stats: more starts than weeks since counting began", () => {
    const late = value(simFranchiseTo(beforeStats(at(6)), data, 9)).state;
    expect(late.linesFrom).toBe(6);
    expect(refusal(late)).toBeNull();
    const [id, held] = Object.entries(late.lines ?? {}).find(([, l]) => l.starts === 3) as [string, StoredSeasonLine];
    expect(refusal({ ...late, lines: { ...late.lines, [id]: { ...held, starts: 4 } } })).toMatch(/4 starts in 3 counted weeks/);
  });

  it("no real save is refused: every week's start, a week partly played, and the playoffs, whole season and from week 6", () => {
    let old = beforeStats(at(6));
    for (let w = 1; w <= WEEKS + 1; w++) {
      expect(refusal(at(w)), `week ${w}`).toBeNull();
      if (w < 6) continue;
      expect(refusal(old), `from week 6, week ${w}`).toBeNull();
      if (w <= WEEKS) old = value(simFranchiseTo(old, data, w + 1)).state;
    }
    let s = at(1);
    for (const g of s.season.schedule.filter((x) => x.week === 1)) {
      s = value(simFranchiseGame(s, data, g.id)).state;
      expect(refusal(s), g.id).toBeNull();
    }
  });
});

describe("S1.8: long", () => {
  const add = (...games: readonly number[][][]): readonly (readonly number[])[] => games.reduce<StoredSeasonLine>((sum, totals) => addSeasonLines(sum, { starts: 0, totals }), { starts: 0, totals: [] }).totals;

  it("a first catch of -3 yards gives -3, with or without an earlier target; an 8-yard catch then makes it 8", () => {
    const target = [[], [], [2, 0, 0, 0, 0]];
    const lost = [[], [], [1, 1, -3, 0, -3]];
    const eight = [[], [], [1, 1, 8, 0, 8]];
    expect(add(lost)[2]).toEqual([1, 1, -3, 0, -3]);
    expect(add(target, lost)[2]).toEqual([3, 1, -3, 0, -3]);
    expect(add(lost, target)[2]).toEqual([3, 1, -3, 0, -3]);
    expect(add(target, lost, eight)[2]).toEqual([4, 2, 5, 0, 8]);
    expect(add(eight, lost)[2]).toEqual([2, 2, 5, 0, 8]);
  });

  it("a missed field goal leaves long alone; a carry for a loss sets it", () => {
    const miss = [[], [], [], [], [0, 1, 0, 1, 1]];
    const made = [[], [], [], [], [1, 1, 33, 0, 0]];
    expect(add(miss, made, miss)[4]).toEqual([1, 3, 33, 2, 2]);
    expect(add([[], [1, -2, 0, -2]], [[], [1, -5, 0, -5]])[1]).toEqual([2, -7, 0, -2]);
  });
});
