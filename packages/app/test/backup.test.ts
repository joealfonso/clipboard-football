// Franchise backup files, milestone A (engineer's tests): the main path, each refusal, the committed
// fixtures, the read-only check and the comparison.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, SeasonResult } from "@clipboard-football/shared";
import { BACKUP_MAX_BYTES, BACKUP_WAIT_MS, buildBackup, compareBackup, readBackup } from "../src/engine/backup";
import type { FranchiseReply, SaveFacts } from "../src/engine/protocol";
import { roundName } from "../src/ui/season";
import { BackupWorker, FIXTURES, HERE, M5_ROSTERS, OLDER_BUILD, data, digestOf, fileOf, fixtureSave, fixtureText, read, wrap } from "./backup-support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const NOW = new Date(2026, 11, 26, 14, 30);

/** The M5 fixture's franchise with its week 3 game begun again under this build, `n` answers in. */
function inGame(n: number): { w: BackupWorker; save: FranchiseState } {
  const w = new BackupWorker();
  w.want({ op: "load", save: fixtureSave(M5_ROSTERS) }, "opened");
  w.play(n);
  return { w, save: w.save() };
}

async function factsOf(save: unknown): Promise<SaveFacts> {
  const r = await new BackupWorker().check(save);
  if (r.op !== "saveChecked" || !r.ok) throw new Error(JSON.stringify(r));
  return r.facts;
}

describe("building and reading a file", () => {
  it("goes out and back byte for byte, with a kept game, and changes nothing in the worker", async () => {
    const { w, save } = inGame(30);
    const built = await buildBackup({ writtenAt: NOW.toISOString(), save }, new Date());
    if (!built.ok) throw new Error("not built");
    expect(Object.keys(JSON.parse(built.text) as object)).toEqual(["format", "fileVersion", "savedAt", "sha256", "save"]);
    expect(built.name).toBe("clipboard-football-stags-2026-12-26-1430.json");
    expect(built.bytes).toBe(Buffer.byteLength(built.text));

    const state = w.fs.current;
    const before = JSON.stringify(state);
    const r = await read(built.text, w);
    if (!r.ok) throw new Error(r.reason);
    expect(JSON.stringify(r.save)).toBe(JSON.stringify(save));
    expect(r.savedAt).toBe(NOW.toISOString());
    expect(w.fs.current).toBe(state);
    expect(JSON.stringify(state)).toBe(before);
    const peek = w.want({ op: "peekUserGame" }, "userGamePeek").peek;
    expect(r.facts).toMatchObject({ seed: 2026, team: { id: "T00", nickname: "Stags" }, seasonIndex: 0, phase: "regularSeason", openWeek: 3, openRound: null, nextPick: null, gamesFinalInOpen: 0, warnings: [], game: { status: "kept", peek } });
    expect(r.facts.gamesFinal).toBe(save.season.results.length);
    expect(r.facts.record.wins + r.facts.record.losses + r.facts.record.ties).toBe(2);
    expect(r.facts.game.status === "kept" && r.facts.game.plays).toBeGreaterThan(5);
    // The game goes on where it was.
    expect(w.want({ op: "startUserGame" }, "userGame").resumed).toBe(true);
  });

  it("re-indented, or with a byte order mark, it still reads", async () => {
    const text = `\uFEFF${JSON.stringify(JSON.parse(fixtureText(M5_ROSTERS)), null, 2)}`;
    expect(await read(text)).toMatchObject({ ok: true });
  });

  it("takes the time of export when the record has none", async () => {
    for (const writtenAt of ["", "yesterday", "2026-12-26"]) {
      const b = await buildBackup({ writtenAt, save: {} }, NOW);
      expect(b.ok && b.name).toBe("clipboard-football-franchise-2026-12-26-1430.json");
      expect(b.ok && (JSON.parse(b.text) as { savedAt: string }).savedAt).toBe(NOW.toISOString());
    }
  });

  it("makes no file from what JSON can't hold", async () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = loop;
    for (const save of [loop, undefined, { n: 1n }]) expect(await buildBackup({ writtenAt: "", save }, NOW)).toEqual({ ok: false });
  });
});

describe("refusals", () => {
  const small = '{"schemaVersion":1}';
  const never = (): Promise<FranchiseReply> => Promise.reject(new Error("the worker was asked"));
  const reason = async (text: string, check: (save: unknown) => Promise<FranchiseReply> = never): Promise<string> => {
    const r = await readBackup(fileOf(text), check);
    return r.ok ? "ok" : r.reason;
  };

  it("too big, before any read; exactly 16 MB is read", async () => {
    const text = vi.fn(() => Promise.resolve("x"));
    expect(await readBackup({ size: BACKUP_MAX_BYTES + 1, text }, never)).toEqual({ ok: false, reason: "tooBig" });
    expect(text).not.toHaveBeenCalled();
    expect(await readBackup({ size: BACKUP_MAX_BYTES, text }, never)).toEqual({ ok: false, reason: "wrongFile" });
  });

  it("a file that won't open", async () => {
    expect(await readBackup({ size: 1, text: () => Promise.reject(new Error("gone")) }, never)).toEqual({ ok: false, reason: "unreadable" });
  });

  it.each(["", "{", "hello", "null", "[]", '{"format":"other"}', wrap(small).slice(0, 20)])("wrong file: %j", async (text) => {
    expect(await reason(text)).toBe("wrongFile");
  });

  it("damaged or changed", async () => {
    const good = wrap(small);
    const deep = `${"[".repeat(100_000)}${"]".repeat(100_000)}`;
    const texts = [
      good.slice(0, 60),
      good.slice(0, -1),
      good.replace('"schemaVersion":1', '"schemaVersion":2'),
      wrap(small, { sha256: digestOf("other") }),
      wrap(small, { sha256: 7 }),
      ...[0, 1.5, "1", null, -1].map((fileVersion) => wrap(small, { fileVersion })),
      ...["", "2026-12-26", "2026-02-30T00:00:00.000Z", 5, null].map((savedAt) => wrap(small, { savedAt })),
      good.replace(/,"save":.*$/, "}"),
      wrap(deep),
      // Shallow enough to hash everywhere: only the nesting limit calls it damaged.
      wrap(`${"[".repeat(1_100)}${"]".repeat(1_100)}`),
    ];
    for (const t of texts) expect(await reason(t), t.slice(0, 200)).toBe("damaged");
  });

  it("can't read: a newer file, a save the worker refuses, a worker that fails", async () => {
    expect(await reason(wrap(small, { fileVersion: 2 }))).toBe("cantRead");
    const w = new BackupWorker();
    const save = fixtureSave(M5_ROSTERS);
    const other = Object.keys(save.rosters).find((t) => t !== "T00") as string;
    const saves = [
      JSON.stringify({ ...save, lines: [] }),
      JSON.stringify({ ...save, schemaVersion: 2 }),
      JSON.stringify(save).replace('"settings":{', '"settings":{"__proto__":{"a":1},'),
      JSON.stringify({ ...save, rosters: { ...save.rosters, [other]: [...(save.rosters[other] as string[]), (save.rosters["T00"] as string[])[0]] } }),
      `${"[".repeat(100)}${"]".repeat(100)}`,
      "null",
    ];
    for (const s of saves) expect(await reason(wrap(s), w.check), s.slice(0, 80)).toBe("cantRead");
    expect(w.fs.current).toBeNull();
    expect(await reason(wrap(small))).toBe("cantRead");
  });

  it("a read or a check that never answers ends in a refusal", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const stuck = <T>(): Promise<T> => new Promise(() => undefined);
      const a = readBackup({ size: 1, text: stuck }, never);
      await vi.advanceTimersByTimeAsync(BACKUP_WAIT_MS);
      expect(await a).toEqual({ ok: false, reason: "unreadable" });
      let asked = (): void => undefined;
      const reached = new Promise<void>((resolve) => (asked = resolve));
      const b = readBackup(fileOf(wrap(small)), () => (asked(), stuck()));
      await reached;
      await vi.advanceTimersByTimeAsync(BACKUP_WAIT_MS);
      expect(await b).toEqual({ ok: false, reason: "cantRead" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the committed fixtures", () => {
  it.each(FIXTURES)("%s loads, and its game in progress restarts under this build", async (name) => {
    const w = new BackupWorker();
    const r = await read(fixtureText(name), w);
    if (!r.ok) throw new Error(r.reason);
    expect(r.facts.game).toEqual({ status: "restarts" });
    expect(w.want({ op: "load", save: r.save }, "opened")).toMatchObject({ userGame: "restarted", warnings: r.facts.warnings });
  });

  it("hold what they were made for", () => {
    const old = fixtureSave(OLDER_BUILD);
    for (const k of ["depth", "stamina", "injuries"]) expect(old).not.toHaveProperty(k);
    expect(old.settings).not.toHaveProperty("roster");
    const m5 = fixtureSave(M5_ROSTERS);
    expect(m5.settings.roster).toEqual({ depth: true, rotation: true, injuries: true });
    expect(m5.depth?.WR?.length).toBeGreaterThan(1);
    expect(Object.keys(m5.stamina ?? {}).length).toBe(m5.players.length);
    expect(m5.injuries?.length).toBeGreaterThan(0);
    expect(m5.training?.log.length).toBeGreaterThan(0);
    for (const s of [old, m5]) expect(s.userGameInProgress?.log.length).toBeGreaterThan(0);
  });
});

describe("the check", () => {
  it("says a log that won't replay restarts, as starting it does", async () => {
    const { save } = inGame(12);
    const held = save.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>;
    const bad = { ...save, userGameInProgress: { ...held, log: [...held.log.slice(0, -1), { seq: 9999, path: ["nope"] }] } };
    expect((await factsOf(bad)).game).toEqual({ status: "restarts" });
    const w = new BackupWorker();
    w.want({ op: "load", save: bad }, "opened");
    expect(w.want({ op: "startUserGame" }, "userGame").restarted).toBe(true);
  });

  it("an exception inside it is a refusal with a message", () => {
    const w = new BackupWorker();
    const save = new Proxy({}, { get: () => { throw new Error("boom"); } });
    w.fs.handle({ op: "checkSave", save });
    expect(w.sent).toEqual([{ t: "franchise", res: { op: "saveChecked", ok: false, message: "boom" } }]);
  });
});

describe("the open round's name", () => {
  it("is the hub's, in the first round and the title game, and null in the regular season", async () => {
    // Every game but the season's last is given a copy of a real result, so the playoffs are one game away.
    const { training, userGameInProgress, ...save } = fixtureSave(OLDER_BUILD);
    void [training, userGameInProgress];
    const { schedule, results } = save.season;
    const like = results.find((r) => r.score.home > r.score.away) as SeasonResult;
    const last = schedule.reduce((a, g) => (g.week >= a.week ? g : a));
    const filled = schedule.filter((g) => g !== last).map(({ id, week, home, away }) => results.find((r) => r.gameId === id) ?? { ...like, gameId: id, week, home, away });
    const w = new BackupWorker();
    w.want({ op: "load", save: { ...save, season: { ...save.season, results: filled } } }, "opened");
    expect((await factsOf(w.save())).openRoundName).toBeNull();
    const named = async (): Promise<string | null> => {
      const f = await factsOf(w.save());
      const hub = roundName(w.want({ op: "bracket" }, "bracket").bracket, w.want({ op: "seasonView" }, "season").view.openRound);
      expect(f.openRoundName).toBe(hub);
      return f.openRoundName;
    };
    w.want({ op: "simGame", gameId: last.id }, "sim");
    expect(await named()).toBe(data.playoffs.rounds[0]?.name);
    w.want({ op: "simTo", week: data.schedule.weeks + data.playoffs.rounds.length + 1 }, "sim");
    expect(await named()).toBe(data.league.titleGame);
    w.want({ op: "simWeek", includeUser: true }, "sim");
    expect(await factsOf(w.save())).toMatchObject({ phase: "complete", openRound: null, openRoundName: null });
  });
});

describe("comparing", () => {
  it("names every case by place, on real saves", async () => {
    const far = inGame(40).save;
    const near = inGame(15).save;
    const [farFacts, nearFacts] = [await factsOf(far), await factsOf(near)];
    const a = { save: far, facts: farFacts };
    const b = { save: near, facts: nearFacts };
    expect(compareBackup(a, null)).toEqual({ verdict: "nothingHere" });
    expect(compareBackup(a, { facts: farFacts, stored: structuredClone(far) })).toEqual({ verdict: "identical" });
    // Only what is stored counts as identical: memory alone doesn't.
    expect(compareBackup(a, { facts: farFacts, stored: near })).toEqual({ verdict: "samePlace" });
    expect(compareBackup(a, { facts: farFacts, stored: undefined })).toEqual({ verdict: "samePlace" });
    expect(compareBackup(a, { facts: null, stored: {} })).toEqual({ verdict: "hereWontOpen" });
    expect(compareBackup(a, { facts: nearFacts, stored: near })).toEqual({ verdict: "newer", differs: "plays" });
    expect(compareBackup(b, { facts: farFacts, stored: far })).toEqual({ verdict: "older", differs: "plays" });
    // The older build's copy restarts its game, so it stands at kickoff.
    const kickoff = await factsOf({ ...far, userGameInProgress: { ...far.userGameInProgress, build: { ...HERE, codeHash: "other" } } });
    expect(compareBackup({ save: {}, facts: kickoff }, { facts: nearFacts, stored: near })).toEqual({ verdict: "older", differs: "plays" });
  });

  it("goes season, phase, step, games, plays", async () => {
    const base = await factsOf(fixtureSave(M5_ROSTERS));
    const verdict = (over: Partial<SaveFacts>, here: Partial<SaveFacts> = {}) => compareBackup({ save: 1, facts: { ...base, ...over } }, { facts: { ...base, ...here }, stored: 2 });
    const draft: Partial<SaveFacts> = { phase: "draft", openWeek: null, picksMade: 70, gamesFinal: 0 };
    expect(verdict({ seed: 1 })).toEqual({ verdict: "different" });
    expect(verdict({ team: { ...base.team, id: "T01" } })).toEqual({ verdict: "different" });
    expect(verdict({ seasonIndex: 1, ...draft })).toEqual({ verdict: "newer", differs: "season" });
    expect(verdict(draft)).toEqual({ verdict: "older", differs: "phase" });
    expect(verdict(draft, { ...draft, picksMade: 411 })).toEqual({ verdict: "older", differs: "step" });
    expect(verdict({ openWeek: 5, gamesFinal: 64 })).toEqual({ verdict: "newer", differs: "step" });
    expect(verdict({ gamesFinal: base.gamesFinal + 7 })).toEqual({ verdict: "newer", differs: "games" });
    const playoffs: Partial<SaveFacts> = { phase: "playoffs", openWeek: null, openRound: 2, gamesFinal: 278 };
    expect(verdict(playoffs, { ...playoffs, openRound: 3, gamesFinal: 282 })).toEqual({ verdict: "older", differs: "step" });
    expect(verdict(playoffs, { phase: "complete", openWeek: null, gamesFinal: 285 })).toEqual({ verdict: "older", differs: "phase" });
  });
});
