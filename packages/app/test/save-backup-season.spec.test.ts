// The season-long half of save-backup.spec.test.ts (docs/specs/m4-save-backup-systems.md): EX1 and
// EX10 at the playoffs and a finished season, EX9's names guard, and the design needs that take a
// season to reach. One season is played once and shared. Expectations come from the spec.

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildBackup, compareBackup } from "../src/engine/backup";
import type { BackupVerdict, ReadBackup } from "../src/engine/backup";
import type { SaveFacts } from "../src/engine/protocol";
import { BackupWorker, data, read, type Reply } from "./backup-support";

const SEED = 2026;
const USER = "T02";
const SLOW = 240_000;
const j = (v: unknown): string => JSON.stringify(v);
// Loose view of a save, for reading places and editing by hand.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

async function backupText(save: unknown, writtenAt = "2026-12-26T14:30:00.000Z"): Promise<string> {
  const b = await buildBackup({ writtenAt, save }, new Date(writtenAt));
  if (!b.ok) throw new Error("no file");
  return b.text;
}
const ok = (r: ReadBackup): Extract<ReadBackup, { ok: true }> => {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r;
};
const season = (w: BackupWorker): Reply<"season">["view"] => w.want({ op: "seasonView" }, "season").view;
function facts(save: unknown): SaveFacts {
  const r = new BackupWorker().want({ op: "checkSave", save: structuredClone(save) }, "saveChecked");
  if (!r.ok) throw new Error(r.message);
  return r.facts;
}

const S = {} as Record<"week5" | "week9" | "playoffs" | "oneGameIn" | "nextRound" | "complete", Raw>;

beforeAll(() => {
  const w = new BackupWorker();
  w.want({ op: "create", seed: SEED, userTeam: USER, draftSlot: 5, standouts: true, closeCalls: true }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  w.want({ op: "simTo", week: 5 }, "sim");
  S.week5 = w.save();
  w.want({ op: "simTo", week: 9 }, "sim");
  S.week9 = w.save();
  w.want({ op: "simTo", week: season(w).weeks + 1 }, "sim");
  S.playoffs = w.save();
  const v = season(w);
  const first = v.playoffGames.find((g) => g.round === v.openRound && g.id !== v.userGame?.gameId)!;
  w.want({ op: "simGame", gameId: first.id }, "sim");
  S.oneGameIn = w.save();
  w.want({ op: "simWeek", includeUser: true }, "sim");
  S.nextRound = w.save();
  for (let i = 0; i < 8 && season(w).phase !== "complete"; i++) w.want({ op: "simWeek", includeUser: true }, "sim");
  S.complete = w.save();
}, SLOW);

afterEach(() => {
  vi.unstubAllGlobals();
});

const STATES = ["playoffs", "oneGameIn", "nextRound", "complete"] as const;

async function roundTrip(save: unknown): Promise<void> {
  const before = j(save);
  const r = ok(await read(await backupText(save)));
  expect(j(r.save)).toBe(before);
  const w = new BackupWorker();
  w.want({ op: "load", save: structuredClone(r.save) }, "opened");
  expect(j(w.save())).toBe(before);
}

describe("EX1 and EX10 at the end of a season", () => {
  it("EX1 setup: each state is at that point", () => {
    expect([S.week5.phase, S.week9.phase]).toEqual(["regularSeason", "regularSeason"]);
    expect([S.playoffs.phase, S.playoffs.season.playoffs.results.length]).toEqual(["playoffs", 0]);
    expect([S.oneGameIn.phase, S.oneGameIn.season.playoffs.results.length]).toEqual(["playoffs", 1]);
    expect(S.nextRound.phase).toBe("playoffs");
    expect(facts(S.nextRound).openRound).toBeGreaterThan(facts(S.playoffs).openRound!);
    expect(S.complete.phase).toBe("complete");
  });

  it.each(STATES)("EX1 %s", async (name) => {
    await roundTrip(S[name]);
  }, SLOW);

  it.each(STATES)("EX10 EX1 passes with no crypto.subtle: %s", async (name) => {
    const withIt = await backupText(S[name]);
    vi.stubGlobal("crypto", { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) });
    expect((globalThis.crypto as Partial<Crypto>).subtle).toBeUndefined();
    expect(await backupText(S[name])).toBe(withIt);
    await roundTrip(S[name]);
  }, SLOW);
});

// ---------------------------------------------------------------- EX9

const json = (path: string): Raw => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const PLAYER_NAMES = json("../../../data/players/names.json") as { first: string[]; last: string[] };
const TEAMS = (json("../../../data/teams/names.json") as { teams: { place: string; nickname: string }[] }).teams;
const FULL = new Set(PLAYER_NAMES.first.flatMap((f) => PLAYER_NAMES.last.map((l) => `${f} ${l}`)));
const PLACES = new Set(TEAMS.map((t) => t.place));
const NICKNAMES = new Set(TEAMS.map((t) => t.nickname));

/** Every name in a file that isn't from the two lists, and how many names were looked at. */
function namesIn(text: string): { bad: string[]; players: number; teams: number } {
  const out = { bad: [] as string[], players: 0, teams: 0 };
  const walk = (v: unknown, path: string): void => {
    if (typeof v !== "object" || v === null) return;
    const o = v as Record<string, unknown>;
    const isTeam = "nickname" in o || "place" in o;
    if (isTeam) {
      out.teams++;
      if (!PLACES.has(o["place"] as string)) out.bad.push(`${path}.place=${String(o["place"])}`);
      if (!NICKNAMES.has(o["nickname"] as string)) out.bad.push(`${path}.nickname=${String(o["nickname"])}`);
    }
    for (const [k, x] of Object.entries(o)) {
      if (/name$/i.test(k) && k !== "nickname" && typeof x === "string") {
        out.players++;
        if (!FULL.has(x)) out.bad.push(`${path}.${k}=${x}`);
      }
      walk(x, `${path}.${k}`);
    }
  };
  walk((JSON.parse(text) as { save: unknown }).save, "save");
  return out;
}

describe("EX9 only made-up names leave the app", () => {
  it("EX9 every player, team place and nickname in a season-end file is from the lists", async () => {
    const found = namesIn(await backupText(S.complete));
    expect(found.bad).toEqual([]);
    expect(found.players).toBeGreaterThanOrEqual(S.complete.players.length);
    expect(S.complete.players.length).toBeGreaterThan(1000);
    expect(found.teams).toBeGreaterThanOrEqual(32);
  });

  // Players and teams are all made with the franchise, so more seeds need no season.
  it.each([1, 2, 7, 99])("EX9 seed %i", async (seed) => {
    const w = new BackupWorker();
    w.want({ op: "create", seed, userTeam: USER, draftSlot: 5, standouts: true, closeCalls: true }, "opened");
    const found = namesIn(await backupText(w.save()));
    expect(found.bad).toEqual([]);
    expect(found.players).toBeGreaterThan(1000);
    expect(found.teams).toBeGreaterThanOrEqual(32);
  }, SLOW);

  it("EX9 the guard catches a planted player, place and nickname", async () => {
    const planted = structuredClone(S.complete) as Raw;
    planted.players[123].name = "Zzyzx Planted";
    planted.teams[3].place = "Nowhere City";
    planted.teams[4].nickname = "Interlopers";
    const bad = namesIn(await backupText(planted)).bad;
    expect(bad).toHaveLength(3);
    expect(bad.join()).toContain("Zzyzx Planted");
    expect(bad.join()).toContain("Nowhere City");
    expect(bad.join()).toContain("Interlopers");
  });
});

// ---------------------------------------------------------------- design needs

async function verdict(file: unknown, here: unknown, fileAt: string): Promise<BackupVerdict> {
  return compareBackup(ok(await read(await backupText(file, fileAt))), { facts: facts(here), stored: here });
}

const recordOf = (s: Raw): { wins: number; losses: number; ties: number } => {
  const record = { wins: 0, losses: 0, ties: 0 };
  for (const r of s.season.results as Raw[]) {
    if (r.home !== USER && r.away !== USER) continue;
    const mine = r.home === USER ? r.score.home - r.score.away : r.score.away - r.score.home;
    record[mine > 0 ? "wins" : mine < 0 ? "losses" : "ties"]++;
  }
  return record;
};

describe("design needs: the place in full, late in a season", () => {
  it("design needs 1: week, round, games final and record", () => {
    for (const [name, week] of [["week5", 5], ["week9", 9]] as const) {
      expect(facts(S[name])).toMatchObject({ openWeek: week, openRound: null, nextPick: null, gamesFinal: S[name].season.results.length, gamesFinalInOpen: 0, record: recordOf(S[name]), seasonIndex: 0 });
    }
    const all = (s: Raw): number => s.season.results.length + s.season.playoffs.results.length;
    for (const name of STATES) {
      const s = S[name];
      expect(facts(s), name).toMatchObject({ phase: s.phase, openWeek: null, nextPick: null, gamesFinal: all(s), record: recordOf(s), seed: SEED });
    }
    expect(facts(S.playoffs)).toMatchObject({ openRound: 1, gamesFinalInOpen: 0 });
    expect(facts(S.oneGameIn)).toMatchObject({ openRound: 1, gamesFinalInOpen: 1 });
    expect(facts(S.nextRound)).toMatchObject({ openRound: 2, gamesFinalInOpen: 0 });
    expect(facts(S.complete).openRound).toBeNull();
    expect(facts(S.playoffs).openRoundName).toBe(data.playoffs.rounds[0]?.name);
    expect(facts(S.nextRound).openRoundName).toBe(data.playoffs.rounds[1]?.name);
    for (const s of [S.week9, S.complete]) expect(facts(s).openRoundName).toBeNull();
  });
});

describe("design needs: which copy is further along, late in a season", () => {
  it.each([
    ["week 5 against week 9", "week5", "week9", "step"],
    ["the regular season against the playoffs", "week9", "playoffs", "phase"],
    ["fewer playoff games final", "playoffs", "oneGameIn", "games"],
    ["an earlier playoff round", "oneGameIn", "nextRound", "step"],
    ["the playoffs against a finished season", "nextRound", "complete", "phase"],
  ] as const)("design needs 2: %s", async (_, behind, ahead, differs) => {
    for (const at of ["2027-03-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"]) {
      expect(await verdict(S[behind], S[ahead], at)).toEqual({ verdict: "older", differs });
      expect(await verdict(S[ahead], S[behind], at)).toEqual({ verdict: "newer", differs });
    }
  }, SLOW);

  it("design needs 2: a finished season against itself is identical", async () => {
    expect(await verdict(S.complete, S.complete, "2027-03-01T00:00:00.000Z")).toEqual({ verdict: "identical" });
  });

  it("design needs 2: an earlier season is older even at a later week", () => {
    // There is no off-season yet, so season 2 is made by hand from the facts.
    const nine = facts(S.week9);
    const nextSeason: SaveFacts = { ...facts(S.week5), seasonIndex: 1 };
    expect(compareBackup({ save: S.week9, facts: nine }, { facts: nextSeason, stored: {} })).toEqual({ verdict: "older", differs: "season" });
    expect(compareBackup({ save: S.week5, facts: nextSeason }, { facts: nine, stored: {} })).toEqual({ verdict: "newer", differs: "season" });
  });
});
