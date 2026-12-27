// Acceptance criteria EX1 to EX8, EX10 and EX11 of docs/specs/m4-save-backup-systems.md, and the two
// things the design needs from systems (the place in full; the verdict, never by saved time). The
// states that need a whole season (playoffs, complete, EX9, week 5 against week 9) are in
// save-backup-season.spec.test.ts. Expectations come from the spec, not from the code.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseBuild, FranchiseState } from "@clipboard-football/shared";
import { buildBackup, compareBackup, readBackup } from "../src/engine/backup";
import type { ReadBackup } from "../src/engine/backup";
import type { FranchiseReply, SaveFacts } from "../src/engine/protocol";
import { BackupWorker, FIXTURES, HERE, OLDER_BUILD, digestOf, fileOf, fixtureText, read, wrap, type Reply } from "./backup-support";
import { scriptedAnswer } from "./support";

const SEED = 2026;
const USER = "T02";
const SAVED_AT = "2026-12-26T14:30:00.000Z";
const MB16 = 16 * 1024 * 1024;
const SLOW = 120_000;

const j = (v: unknown): string => JSON.stringify(v);
const clone = <T>(v: T): T => structuredClone(v);
// Loose view of a save, for reading places and editing by hand.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

async function backupText(save: unknown, writtenAt = SAVED_AT): Promise<string> {
  const b = await buildBackup({ writtenAt, save }, new Date(writtenAt));
  if (!b.ok) throw new Error("no file");
  return b.text;
}
const ok = (r: ReadBackup): Extract<ReadBackup, { ok: true }> => {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r;
};
function loaded(save: unknown, build: FranchiseBuild = HERE): { w: BackupWorker; opened: Reply<"opened"> } {
  const w = new BackupWorker(build);
  return { w, opened: w.want({ op: "load", save: clone(save) }, "opened") };
}
function facts(save: unknown, build: FranchiseBuild = HERE): SaveFacts {
  const r = new BackupWorker(build).want({ op: "checkSave", save: clone(save) }, "saveChecked");
  if (!r.ok) throw new Error(r.message);
  return r.facts;
}
const season = (w: BackupWorker): Reply<"season">["view"] => w.want({ op: "seasonView" }, "season").view;
/** Sims whole weeks until the user has a game in the open week. */
function toUserGame(w: BackupWorker): void {
  for (let i = 0; i < 4 && season(w).userGame === null; i++) w.want({ op: "simWeek", includeUser: false }, "sim");
  expect(season(w).userGame).not.toBeNull();
}
function acceptedTrade(w: BackupWorker): void {
  const mine = w.want({ op: "teamSummary", teamId: USER }, "teamSummary").summary;
  for (const t of w.want({ op: "leagueSummaries" }, "leagueSummaries").summaries) {
    if (t.teamId === USER) continue;
    for (const [pos, ps] of Object.entries(mine.positions)) {
      const theirs = t.positions[pos as keyof typeof t.positions].players;
      const give = ps.players[0];
      const get = theirs[theirs.length - 1];
      if (give === undefined || get === undefined) continue;
      const offer = { partner: t.teamId, give: [give.id], get: [get.id] };
      if (w.want({ op: "evaluateTrade", offer }, "trade").preview.answer.code !== "accepted") continue;
      expect(w.want({ op: "proposeTrade", offer }, "tradeProposed").answer.code).toBe("accepted");
      return;
    }
  }
  throw new Error("no accepted trade found");
}

/** Every state EX1 names that doesn't need a whole season, from one M5 franchise. */
const S = {} as Record<"draftStart" | "midDraft" | "draftDone" | "afterTrade" | "midSeason" | "kickoff" | "midGameEarly" | "midGame", Raw>;
let otherTeam: Raw;
let otherSeed: Raw;

beforeAll(() => {
  const w = new BackupWorker();
  w.want({ op: "create", seed: SEED, userTeam: USER, draftSlot: 5, standouts: true, closeCalls: true }, "opened");
  S.draftStart = w.save();
  w.want({ op: "runDraft", maxPicks: 40, through: "end" }, "draft");
  if (w.want({ op: "draftView" }, "draft").view.userOnClock) w.want({ op: "autoPick" }, "draft");
  S.midDraft = w.save();
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  S.draftDone = w.save();
  acceptedTrade(w);
  S.afterTrade = w.save();
  // M5's own data in the later states: a changed depth chart and a drilled project.
  const receivers = w.want({ op: "teamSummary", teamId: USER }, "teamSummary").summary.positions.WR.players;
  w.want({ op: "moveUpDepth", position: "WR", playerId: receivers[1]!.id }, "depth");
  const view = w.want({ op: "setProject", playerId: receivers[2]!.id }, "training").view;
  w.want({ op: "trainProject", rating: view.project!.choices[0]!.rating }, "training");
  w.want({ op: "simTo", week: 3 }, "sim");
  toUserGame(w);
  S.midSeason = w.save();
  w.want({ op: "startUserGame" }, "userGame");
  S.kickoff = w.save();
  w.play(4);
  S.midGameEarly = w.save();
  w.play(14);
  S.midGame = w.save();
  for (const [seed, team] of [[SEED, "T03"], [SEED + 1, USER]] as const) {
    const o = new BackupWorker();
    o.want({ op: "create", seed, userTeam: team, draftSlot: 5, standouts: true, closeCalls: true }, "opened");
    if (seed === SEED) otherTeam = o.save();
    else otherSeed = o.save();
  }
}, SLOW);

afterEach(() => {
  vi.unstubAllGlobals();
});

const STATES = ["draftStart", "midDraft", "draftDone", "afterTrade", "midSeason", "midGame"] as const;

async function roundTrip(name: keyof typeof S): Promise<void> {
  const before = j(S[name]);
  const r = ok(await read(await backupText(S[name])));
  expect(r.savedAt).toBe(SAVED_AT);
  expect(j(r.save)).toBe(before);
  // Import: the file's save is what gets stored and loaded.
  expect(j(loaded(r.save).w.save())).toBe(before);
}

describe("the states are where they claim to be", () => {
  it("EX1 setup: each state is at that point of an M5 franchise", () => {
    for (const s of Object.values(S)) {
      expect(s.settings.roster).toEqual({ depth: true, rotation: true, injuries: true });
      for (const k of ["training", "stamina"]) expect(s).toHaveProperty(k);
    }
    // Depth and injuries are stored once there is something to store.
    for (const s of [S.midSeason, S.midGame]) for (const k of ["depth", "injuries"]) expect(s).toHaveProperty(k);
    const total = 32 * loaded(S.draftStart).w.want({ op: "draftView" }, "draft").view.rounds;
    expect([S.draftStart.phase, S.draftStart.draft.picks.length]).toEqual(["draft", 0]);
    expect(S.midDraft.phase).toBe("draft");
    expect(S.midDraft.draft.picks.length).toBeGreaterThan(0);
    expect(S.midDraft.draft.picks.length).toBeLessThan(total);
    expect([S.draftDone.phase, S.draftDone.draft.picks.length, S.draftDone.season.results.length]).toEqual(["regularSeason", total, 0]);
    expect(S.draftDone.trades).toHaveLength(0);
    expect(S.afterTrade.trades).toHaveLength(1);
    expect(j(S.afterTrade.rosters)).not.toBe(j(S.draftDone.rosters));
    expect(S.midSeason.phase).toBe("regularSeason");
    expect(S.midSeason.season.results.length).toBeGreaterThan(16);
    expect(S.midSeason.userGameInProgress ?? null).toBeNull();
    expect(S.midGame.userGameInProgress.log.length).toBeGreaterThan(S.midGameEarly.userGameInProgress.log.length);
  });
});

describe("EX1 export then import is byte for byte", () => {
  it.each(STATES)("EX1 %s", async (name) => {
    await roundTrip(name);
  }, SLOW);

  it("EX1 a game in progress loaded from the file is answered the same way", async () => {
    const r = ok(await read(await backupText(S.midGame)));
    const a = loaded(S.midGame).w;
    const b = loaded(r.save).w;
    const sa = a.want({ op: "startUserGame" }, "userGame");
    const sb = b.want({ op: "startUserGame" }, "userGame");
    expect(j(sb)).toBe(j(sa));
    const answer = scriptedAnswer(sa.request!);
    expect(j(b.want({ op: "answerUserGame", answer }, "userGame"))).toBe(j(a.want({ op: "answerUserGame", answer }, "userGame")));
  }, SLOW);
});

describe("EX2 the file holds the franchise and nothing else", () => {
  it("EX2 exactly the five keys, in order, and the save is the stored state", async () => {
    const text = await backupText(S.midGame);
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(file)).toEqual(["format", "fileVersion", "savedAt", "sha256", "save"]);
    expect(file["format"]).toBe("clipboard-football-franchise");
    expect(file["fileVersion"]).toBe(1);
    expect(file["savedAt"]).toBe(SAVED_AT);
    expect(j(file["save"])).toBe(j(S.midGame));
    // The checksum covers the UTF-8 bytes of JSON.stringify(save).
    expect(file["sha256"]).toBe(createHash("sha256").update(j(S.midGame), "utf8").digest("hex"));
  });

  it("EX2 seeded settings, log, email and device values appear nowhere in it", async () => {
    const seeded = new Map([
      ["clipboard-football.settings", j({ textSize: 150, speed: "SENTINEL-SETTING" })],
      ["clipboard-football.log", j({ gamesStarted: 987654321, note: "SENTINEL-LOG" })],
      ["clipboard-football.saveWrittenAt", "SENTINEL-WRITTEN"],
    ]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => seeded.get(k) ?? null, setItem: () => {}, removeItem: () => {}, key: (i: number) => [...seeded.keys()][i] ?? null, length: seeded.size });
    const record = { writtenAt: SAVED_AT, save: S.midGame, email: "SENTINEL-EMAIL@example.invalid", device: "SENTINEL-DEVICE", settings: "SENTINEL-RECORD-SETTING" };
    const built = await buildBackup(record, new Date());
    if (!built.ok) throw new Error("no file");
    expect(built.text).not.toMatch(/SENTINEL|987654321/);
    expect(built.name).not.toMatch(/SENTINEL/);
    expect(built.bytes).toBe(Buffer.byteLength(built.text, "utf8"));
  });
});

describe("EX3 layout may change, content may not", () => {
  it("EX3 a re-indented file, with or without a byte order mark, loads byte for byte", async () => {
    const file = JSON.parse(await backupText(S.midSeason)) as unknown;
    for (const text of [JSON.stringify(file, null, 2), JSON.stringify(file, null, "\t").replace(/\n/g, "\r\n"), `\uFEFF${j(file)}`]) {
      expect(j(ok(await read(text)).save)).toBe(j(S.midSeason));
    }
  });

  it("EX3 one changed digit anywhere in save is damaged or changed", async () => {
    const text = await backupText(S.midSeason);
    const from = text.indexOf('"save":');
    const digits = [...text.slice(from).matchAll(/\d/g)].map((m) => from + m.index);
    expect(digits.length).toBeGreaterThan(1000);
    const picks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => digits[Math.floor((i * (digits.length - 1)) / 9)]!);
    for (const at of picks) {
      const d = text[at]!;
      const other = d === "9" ? "8" : String(Number(d) + 1);
      const changed = text.slice(0, at) + other + text.slice(at + 1);
      expect(await read(changed), `digit at ${at}`).toEqual({ ok: false, reason: "damaged" });
    }
  }, SLOW);

  it("EX3 a changed, missing or non-text sha256 is damaged or changed", async () => {
    const file = JSON.parse(await backupText(S.midSeason)) as { sha256: string };
    const flipped = (file.sha256[0] === "0" ? "1" : "0") + file.sha256.slice(1);
    for (const sha256 of [flipped, file.sha256.slice(1), "", 5, null, undefined]) {
      expect(await read(j({ ...file, sha256 }))).toEqual({ ok: false, reason: "damaged" });
    }
  });
});

/** EX4's cases, as [label, text, reason]. */
function ex4(text: string): readonly (readonly [string, string, string])[] {
  const file = JSON.parse(text) as Record<string, unknown>;
  const formatEnd = text.indexOf("clipboard-football-franchise") + "clipboard-football-franchise".length;
  const jpeg = new TextDecoder().decode(Uint8Array.from({ length: 4000 }, (_, i) => [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46][i] ?? (i * 37) % 256));
  return [
    ["empty", "", "wrongFile"],
    ["cut at byte 1", text.slice(0, 1), "wrongFile"],
    ["cut inside the format string", text.slice(0, formatEnd - 1), "wrongFile"],
    ["cut just after the format string", text.slice(0, formatEnd), "damaged"],
    ["cut inside the header, in sha256", text.slice(0, text.indexOf('"sha256"') + 20), "damaged"],
    ["cut mid-save", text.slice(0, Math.floor(text.length / 2)), "damaged"],
    ["cut one byte short", text.slice(0, -1), "damaged"],
    ["another JSON object", j({ name: "package", version: 1 }), "wrongFile"],
    ["a JSON array", "[1,2,3]", "wrongFile"],
    ["a JSON number", "7", "wrongFile"],
    ["JSON null", "null", "wrongFile"],
    ["a bare save without the wrapper", j(file["save"]), "wrongFile"],
    ["another format string", j({ ...file, format: "clipboard-football" }), "wrongFile"],
    ["no format", j({ ...file, format: undefined }), "wrongFile"],
    ["plain text", "Dear coach, please run the ball.", "wrongFile"],
    ["a photo", jpeg, "wrongFile"],
    ["fileVersion 2", j({ ...file, fileVersion: 2 }), "cantRead"],
    ["fileVersion 100", j({ ...file, fileVersion: 100 }), "cantRead"],
    ...[0, -1, 1.5, 2.5, "1", "2", null, undefined, true, [2]].map((v) => [`fileVersion ${j(v)}`, j({ ...file, fileVersion: v }), "damaged"] as const),
    ["savedAt not a time", j({ ...file, savedAt: "yesterday" }), "damaged"],
    ["savedAt missing", j({ ...file, savedAt: undefined }), "damaged"],
    ["save missing", j({ ...file, save: undefined }), "damaged"],
  ];
}

describe("EX4 refusals", () => {
  it("EX4 each bad file is refused with the table's reason, without a throw or a worker check", async () => {
    const text = await backupText(S.midSeason);
    for (const [label, bad, reason] of ex4(text)) {
      const check = vi.fn(new BackupWorker().check);
      expect(await readBackup(fileOf(bad), check), label).toEqual({ ok: false, reason });
      expect(check, label).not.toHaveBeenCalled();
    }
  }, SLOW);

  it("EX4 16 MB + 1 is too big and its text is never read", async () => {
    const text = vi.fn(() => Promise.resolve("x"));
    expect(await readBackup({ size: MB16 + 1, text }, new BackupWorker().check)).toEqual({ ok: false, reason: "tooBig" });
    expect(text).not.toHaveBeenCalled();
  });

  it("EX4 a good file of exactly 16 MB is not too big", async () => {
    const text = await backupText(S.midSeason);
    const padded = text + " ".repeat(MB16 - Buffer.byteLength(text, "utf8"));
    expect(fileOf(padded).size).toBe(MB16);
    expect((await read(padded)).ok).toBe(true);
  }, SLOW);

  it("EX4 a file that can't be opened is refused, not thrown", async () => {
    const r = await readBackup({ size: 10, text: () => Promise.reject(new Error("NotReadableError")) }, new BackupWorker().check);
    expect(r).toEqual({ ok: false, reason: "unreadable" });
  });
});

const nested = (n: number): string => "[".repeat(n) + "]".repeat(n);
const addField = (json: string, field: string): string => `{${field},${json.slice(1)}`;

/** EX5's cases, as [label, save JSON, reason]: each with a right checksum. */
function ex5(): readonly (readonly [string, string, "cantRead" | "damaged"])[] {
  const save = S.midSeason as Raw;
  const json = j(save);
  const twice = clone(save);
  twice.rosters.T00.push(twice.rosters.T01[0]);
  const inPlayer = clone(save);
  inPlayer.players[0].lines = [];
  const protoTop = json.replace('"settings":{', '"settings":{"__proto__":{"polluted":true},');
  const protoDeep = json.replace('"ratings":{', '"ratings":{"__proto__":1,');
  return [
    ["an added field (newer save)", addField(json, '"fromANewerBuild":{}'), "cantRead"],
    ["an added field inside a player", j(inPlayer), "cantRead"],
    ["a __proto__ key in settings", protoTop, "cantRead"],
    ["a __proto__ key deep in a player's ratings", protoDeep, "cantRead"],
    ["a player on two rosters", j(twice), "cantRead"],
    ["100 nested arrays in an added field", addField(json, `"extra":${nested(100)}`), "cantRead"],
    ["100 nested arrays as the save", nested(100), "cantRead"],
    ["schemaVersion 2", json.replace(/^\{"schemaVersion":1,/, '{"schemaVersion":2,'), "cantRead"],
    ["100,000 nested arrays as the save", nested(100_000), "damaged"],
    ["100,000 nested arrays in an added field", addField(json, `"extra":${nested(100_000)}`), "damaged"],
  ];
}

describe("EX5 a right checksum doesn't make a bad save load", () => {
  it("EX5 the cases are what they claim", () => {
    for (const [label, json] of ex5()) {
      expect(json, label).not.toBe(j(S.midSeason));
      if (!label.includes("__proto__")) continue;
      expect(json, label).toContain('"__proto__":');
      const parsed = JSON.parse(json) as Raw;
      const holder = label.includes("settings") ? parsed.settings : parsed.players[0].ratings;
      expect(Object.hasOwn(holder, "__proto__"), label).toBe(true);
    }
  });

  it("EX5 refused as can't read, or as damaged when it can't be hashed", async () => {
    for (const [label, json, reason] of ex5()) {
      // The checksum is over the text as given; these are all in JSON.stringify's own form.
      expect(await read(wrap(json)), label).toEqual({ ok: false, reason });
    }
    expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
  }, 30_000);
});

/** Records any use of the browser's stores while `run` runs. */
async function touched(run: () => Promise<void>): Promise<string[]> {
  const used: string[] = [];
  for (const name of ["indexedDB", "localStorage", "sessionStorage"]) {
    vi.stubGlobal(name, new Proxy({}, { get: (_, p) => void used.push(`${name}.${String(p)}`) }));
  }
  try {
    await run();
  } finally {
    vi.unstubAllGlobals();
  }
  return used;
}

const boxOf = (w: BackupWorker): string => {
  const before = w.sent.length;
  w.fs.box();
  const m = w.sent[before];
  if (m?.t !== "box") throw new Error("no box score");
  return j(m);
};

describe("EX6 a check or a refusal changes nothing", () => {
  it("EX6 the stored record and the open franchise, game in progress included, are untouched", async () => {
    const stored = { writtenAt: SAVED_AT, save: S.midGame };
    const storedBefore = j(stored);
    const open = (): BackupWorker => {
      const w = loaded(S.midGame).w;
      w.want({ op: "startUserGame" }, "userGame");
      return w;
    };
    const w = open();
    const twin = open();
    const openBefore = j(w.save());
    const boxBefore = boxOf(w);
    const unchanged = (label: string): void => {
      expect(j(w.fs.current), label).toBe(openBefore);
      expect(j(stored), label).toBe(storedBefore);
    };
    const text = await backupText(S.midSeason);
    const bad: readonly string[] = [
      (() => {
        const at = text.indexOf('"seed":') + 7;
        return text.slice(0, at) + (text[at] === "9" ? "8" : String(Number(text[at]) + 1)) + text.slice(at + 1);
      })(),
      ...ex4(text).map((c) => c[1]),
      ...ex5().map((c) => wrap(c[1])),
    ];
    const used = await touched(async () => {
      for (const [i, t] of bad.entries()) {
        expect((await read(t, w)).ok, `case ${i}`).toBe(false);
        unchanged(`case ${i}`);
      }
      expect((await readBackup({ size: MB16 + 1, text: () => Promise.resolve("") }, w.check)).ok).toBe(false);
      // Passing checks: another franchise, another point of this one, another team, and this one itself.
      for (const save of [S.draftStart, S.midSeason, otherTeam, S.midGame]) {
        const r = ok(await read(await backupText(save), w));
        compareBackup(r, { facts: r.facts, stored: stored.save });
        unchanged("passing check");
      }
    });
    expect(used).toEqual([]);
    expect(j(w.save())).toBe(openBefore);
    expect(boxOf(w)).toBe(boxBefore);

    // The game in progress can still be answered, and goes as it would have with no check at all.
    const step = twin.want({ op: "startUserGame" }, "userGame");
    const answer = scriptedAnswer(step.request!);
    expect(j(w.want({ op: "answerUserGame", answer }, "userGame"))).toBe(j(twin.want({ op: "answerUserGame", answer }, "userGame")));
    expect(boxOf(w)).toBe(boxOf(twin));
  }, SLOW);

  it("EX6 a passing check with no franchise open opens none", () => {
    const w = new BackupWorker();
    expect(w.want({ op: "checkSave", save: clone(S.midGame) }, "saveChecked").ok).toBe(true);
    expect(w.fs.current).toBeNull();
    expect((w.ask({ op: "save" }) as FranchiseReply).op).toBe("error");
  });
});

describe("EX7 older builds' files keep loading", () => {
  it("EX7 the older fixture is from before the M5 roster fields", () => {
    const save = (JSON.parse(fixtureText(OLDER_BUILD)) as { save: Raw }).save;
    for (const k of ["depth", "injuries", "stamina"]) expect(save).not.toHaveProperty(k);
    expect(save.settings).not.toHaveProperty("roster");
    for (const k of ["depth", "injuries", "stamina", "roster"]) expect(j(save)).not.toContain(`"${k}":`);
  });

  it.each(FIXTURES)("EX7 %s loads byte for byte", async (name) => {
    const text = fixtureText(name);
    const r = ok(await read(text));
    expect(j(r.save)).toBe(j((JSON.parse(text) as { save: unknown }).save));
    const { w, opened } = loaded(r.save);
    expect(opened.userTeam).toBe((r.save as FranchiseState).settings.userTeam);
    // It can be played on from there.
    w.want({ op: "startUserGame" }, "userGame");
  }, SLOW);

  it("EX7 both committed fixtures are still there", () => {
    expect(FIXTURES).toContain(OLDER_BUILD);
    expect(FIXTURES.length).toBeGreaterThanOrEqual(2);
  });
});

/** What load then startUserGame really do with a file's game in progress. */
function really(save: unknown, build: FranchiseBuild): { restarted: boolean; step: Reply<"userGame"> } {
  const { w, opened } = loaded(save, build);
  const step = w.want({ op: "startUserGame" }, "userGame");
  return { restarted: opened.userGame === "restarted" || step.restarted, step };
}

describe("EX8 the check says beforehand what happens to a game in progress", () => {
  it("EX8 same build keeps the play", async () => {
    const orig = loaded(S.midGame).w.want({ op: "startUserGame" }, "userGame");
    const r = ok(await read(await backupText(S.midGame)));
    expect(r.facts.game.status).toBe("kept");
    const after = really(r.save, HERE);
    expect(after.restarted).toBe(false);
    expect(after.step.resumed).toBe(true);
    expect(j(after.step.request)).toBe(j(orig.request));
    expect(j(after.step.state)).toBe(j(orig.state));
    if (r.facts.game.status !== "kept") return;
    const now = { ...after.step.state!, ...after.step.request!.state };
    expect(r.facts.game.peek).toMatchObject({ gameId: orig.gameId, score: { home: now.score.home, away: now.score.away }, period: now.period, clock: now.clock, started: true });
    expect(r.facts.game.plays).toBeGreaterThan(0);
  }, SLOW);

  it.each(["codeHash", "dataHash"] as const)("EX8 another build (%s) restarts it from kickoff", async (key) => {
    const build = { ...HERE, [key]: "other" };
    const r = ok(await read(await backupText(S.midGame), new BackupWorker(build)));
    expect(r.facts.game).toEqual({ status: "restarts" });
    const after = really(r.save, build);
    expect(after.restarted).toBe(true);
    expect(after.step.resumed).toBe(false);
    const fresh = loaded(S.midSeason, build).w.want({ op: "startUserGame" }, "userGame");
    expect(j(after.step.request)).toBe(j(fresh.request));
    expect(j(after.step.state)).toBe(j(fresh.state));
  }, SLOW);

  it("EX8 another franchise data hash: the check and the load still agree", () => {
    const build = { ...HERE, franchiseDataHash: "other" };
    const f = facts(S.midGame, build);
    expect(f.game.status === "restarts").toBe(really(S.midGame, build).restarted);
  }, SLOW);

  it("EX8 a log that won't replay restarts it, under the same build", async () => {
    const broken = clone(S.midGame);
    broken.userGameInProgress.log[2] = { seq: 999, path: ["no-such-option"] };
    const r = ok(await read(await backupText(broken)));
    expect(r.facts.game).toEqual({ status: "restarts" });
    const after = really(r.save, HERE);
    expect(after.restarted).toBe(true);
    expect(after.step.resumed).toBe(false);
    const fresh = loaded(S.midSeason).w.want({ op: "startUserGame" }, "userGame");
    expect(j(after.step.request)).toBe(j(fresh.request));
  }, SLOW);

  it("EX8 no game in progress is reported as none", async () => {
    expect(ok(await read(await backupText(S.midSeason))).facts.game).toEqual({ status: "none" });
  });
});

describe("EX10 no crypto.subtle (plain http)", () => {
  const noSubtle = (): void => {
    vi.stubGlobal("crypto", { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) });
    expect((globalThis.crypto as Partial<Crypto>).subtle).toBeUndefined();
  };

  it("EX10 the file, checksum included, is the same with and without it", async () => {
    const withIt = await backupText(S.midGame);
    noSubtle();
    const without = await backupText(S.midGame);
    expect(without).toBe(withIt);
    expect((JSON.parse(without) as { sha256: string }).sha256).toBe(createHash("sha256").update(j(S.midGame), "utf8").digest("hex"));
    expect((await read(withIt)).ok).toBe(true);
    expect(digestOf(j(S.midGame))).toBe((JSON.parse(without) as { sha256: string }).sha256);
    vi.unstubAllGlobals();
    expect(globalThis.crypto.subtle).toBeDefined();
    expect((await read(without)).ok).toBe(true);
  }, SLOW);

  it.each(STATES)("EX10 EX1 passes without it: %s", async (name) => {
    noSubtle();
    await roundTrip(name);
  }, SLOW);
});

const NICKNAMES = (JSON.parse(readFileSync(new URL("../../../data/teams/names.json", import.meta.url), "utf8")) as { teams: { nickname: string }[] }).teams.map((t) => t.nickname);
const PATTERN = /^clipboard-football-[a-z0-9-]+-\d{4}-\d{2}-\d{2}-\d{4}\.json$/;
const nameFor = async (nickname: string, writtenAt: string, now = new Date(writtenAt)): Promise<string> => {
  const b = await buildBackup({ writtenAt, save: { settings: { userTeam: "T00" }, teams: [{ id: "T00", nickname }] } }, now);
  if (!b.ok) throw new Error("no file");
  return b.name;
};

describe("EX11 the file name", () => {
  const TZ = process.env["TZ"];
  afterEach(() => {
    if (TZ === undefined) delete process.env["TZ"];
    else process.env["TZ"] = TZ;
  });

  // Local time of savedAt 2026-12-31T23:30Z and 2027-07-05T03:07Z in each zone, worked out by hand.
  it.each([
    ["UTC", "2026-12-31-2330", "2027-07-05-0307"],
    ["America/New_York", "2026-12-31-1830", "2027-07-04-2307"],
    ["Asia/Kolkata", "2027-01-01-0500", "2027-07-05-0837"],
    ["Pacific/Kiritimati", "2027-01-01-1330", "2027-07-05-1707"],
  ])("EX11 every team nickname, local time in %s", async (zone, winter, summer) => {
    process.env["TZ"] = zone;
    expect(NICKNAMES.length).toBeGreaterThanOrEqual(32);
    for (const nickname of NICKNAMES) {
      const slug = nickname.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
      for (const [at, local] of [["2026-12-31T23:30:00.000Z", winter], ["2027-07-05T03:07:00.000Z", summer]] as const) {
        const name = await nameFor(nickname, at);
        expect(name).toBe(`clipboard-football-${slug}-${local}.json`);
        expect(name).toMatch(PATTERN);
      }
    }
  });

  it("EX11 a nickname with other characters is cut to a-z, 0-9 and hyphen", async () => {
    for (const nickname of ["Sea Hawks", "49ers", "O'Malleys", "Ünïcorns", "../..\\Herons", "Herons<>:\"|?*"]) {
      expect(await nameFor(nickname, SAVED_AT), nickname).toMatch(PATTERN);
    }
  });

  it("EX11 a real franchise's file is named for the user's team", async () => {
    process.env["TZ"] = "UTC";
    const me = S.midGame.teams.find((t: Raw) => t.id === USER) as { nickname: string };
    const b = await buildBackup({ writtenAt: SAVED_AT, save: S.midGame }, new Date());
    expect(b.ok && b.name).toBe(`clipboard-football-${me.nickname.toLowerCase()}-2026-12-26-1430.json`);
  });

  it("EX11 with no stored time, the time of export is used, in the name and the file", async () => {
    process.env["TZ"] = "UTC";
    const b = await buildBackup({ writtenAt: "", save: S.draftStart }, new Date("2026-02-03T04:05:00.000Z"));
    if (!b.ok) throw new Error("no file");
    expect(b.name).toMatch(/-2026-02-03-0405\.json$/);
    expect((JSON.parse(b.text) as { savedAt: string }).savedAt).toBe("2026-02-03T04:05:00.000Z");
  });
});

// ---------------------------------------------------------------- what design needs from systems

/** The place read straight from the stored state. */
function placeOf(s: Raw): Partial<SaveFacts> {
  const done = new Set(s.season.results.map((r: Raw) => r.gameId));
  const open: number | null = s.phase === "regularSeason" ? Math.min(...s.season.schedule.filter((g: Raw) => !done.has(g.id)).map((g: Raw) => g.week)) : null;
  const inOpen = new Set(s.season.schedule.filter((g: Raw) => g.week === open).map((g: Raw) => g.id));
  const record = { wins: 0, losses: 0, ties: 0 };
  for (const r of s.season.results as Raw[]) {
    if (r.home !== s.settings.userTeam && r.away !== s.settings.userTeam) continue;
    const mine = r.home === s.settings.userTeam ? r.score.home - r.score.away : r.score.away - r.score.home;
    record[mine > 0 ? "wins" : mine < 0 ? "losses" : "ties"]++;
  }
  const team = s.teams.find((t: Raw) => t.id === s.settings.userTeam);
  return {
    seed: s.seed,
    team: { id: team.id, place: team.place, nickname: team.nickname },
    seasonIndex: s.season.index,
    phase: s.phase,
    openWeek: open,
    openRound: null,
    picksMade: s.draft.picks.length,
    gamesFinal: s.season.results.length,
    gamesFinalInOpen: s.season.results.filter((r: Raw) => inOpen.has(r.gameId)).length,
    record,
  };
}

async function verdict(file: unknown, here: unknown, opts: { fileAt?: string; stored?: unknown } = {}): Promise<ReturnType<typeof compareBackup>> {
  const r = ok(await read(await backupText(file, opts.fileAt ?? SAVED_AT)));
  return compareBackup(r, { facts: facts(here), stored: "stored" in opts ? opts.stored : here });
}

describe("design needs: the place in full", () => {
  it.each(["draftStart", "midDraft", "draftDone", "afterTrade", "midSeason", "midGame"] as const)("design needs 1: place in full, %s", (name) => {
    const f = facts(S[name]);
    expect(f).toMatchObject(placeOf(S[name]));
    if (name === "draftStart" || name === "midDraft") expect(f.nextPick).toBe(S[name].draft.picks.length + 1);
    else expect(f.nextPick).toBeNull();
    expect(f.warnings).toEqual([]);
  });

  it("design needs 1: games final in the open week are counted", () => {
    const w = loaded(S.midSeason).w;
    const v = season(w);
    const game = v.schedule.find((g) => g.week === v.openWeek && g.id !== v.userGame?.gameId)!;
    w.want({ op: "simGame", gameId: game.id }, "sim");
    const s = w.save() as Raw;
    expect(facts(s)).toMatchObject({ ...placeOf(s), gamesFinalInOpen: 1 });
  }, SLOW);
});

describe("design needs: which copy is further along, by place and never by saved time", () => {
  const LATE = "2027-03-01T00:00:00.000Z";
  const EARLY = "2026-01-01T00:00:00.000Z";

  it.each([
    ["fewer draft picks", "draftStart", "midDraft", "step"],
    ["draft against regular season", "midDraft", "draftDone", "phase"],
    ["an earlier week", "draftDone", "midSeason", "step"],
    ["kickoff against a game in progress", "midSeason", "midGame", "plays"],
    ["kickoff of a started game against plays called", "kickoff", "midGame", "plays"],
    ["two points in one game", "midGameEarly", "midGame", "plays"],
  ] as const)("design needs 2: %s is older, and the reverse newer", async (_, behind, ahead, differs) => {
    // The copy behind carries the later saved time, and then the earlier one: the answer is the same.
    for (const at of [LATE, EARLY]) {
      expect(await verdict(S[behind], S[ahead], { fileAt: at })).toEqual({ verdict: "older", differs });
      expect(await verdict(S[ahead], S[behind], { fileAt: at })).toEqual({ verdict: "newer", differs });
    }
  }, SLOW);

  it("design needs 2: more games final in the same week is newer", async () => {
    const w = loaded(S.midSeason).w;
    const v = season(w);
    const others = v.schedule.filter((g) => g.week === v.openWeek && g.id !== v.userGame?.gameId);
    w.want({ op: "simGame", gameId: others[0]!.id }, "sim");
    const one = w.save();
    w.want({ op: "simGame", gameId: others[1]!.id }, "sim");
    expect(await verdict(one, w.save(), { fileAt: LATE })).toEqual({ verdict: "older", differs: "games" });
    expect(await verdict(w.save(), one, { fileAt: EARLY })).toEqual({ verdict: "newer", differs: "games" });
  }, SLOW);

  it("design needs 2: the same file as is stored is identical, whatever the times", async () => {
    for (const name of STATES) {
      expect(await verdict(S[name], S[name], { fileAt: LATE })).toEqual({ verdict: "identical" });
    }
  }, SLOW);

  it("design needs 2: same place with different contents is neither ahead nor behind", async () => {
    for (const at of [LATE, EARLY]) {
      expect(await verdict(S.afterTrade, S.draftDone, { fileAt: at })).toEqual({ verdict: "samePlace" });
    }
  });

  it("design needs 2: nothing to load is judged against storage, not memory", async () => {
    // After a failed write memory is ahead: a file equal to memory is not what is stored.
    expect(await verdict(S.midGame, S.midGame, { stored: S.midSeason })).toEqual({ verdict: "samePlace" });
    expect(await verdict(S.midGame, S.midGame, { stored: undefined })).toEqual({ verdict: "samePlace" });
    // Memory at the mid-game point, storage at the draft, a file between: older than what's here.
    expect(await verdict(S.midSeason, S.midGame, { stored: S.draftDone })).toEqual({ verdict: "older", differs: "plays" });
    // A file equal to the stored record has nothing to load even when memory is ahead.
    expect(await verdict(S.draftDone, S.midGame, { stored: S.draftDone })).toEqual({ verdict: "identical" });
  }, SLOW);

  it("design needs 2: another team or another seed is different, at the same or another place", async () => {
    for (const file of [otherTeam, otherSeed]) {
      expect(await verdict(file, S.draftStart)).toEqual({ verdict: "different" });
      expect(await verdict(file, S.midGame)).toEqual({ verdict: "different" });
    }
  }, SLOW);

  it("design needs 2: with nothing here, or what's here unable to open, no older or newer", async () => {
    const r = ok(await read(await backupText(S.midSeason)));
    expect(compareBackup(r, null)).toEqual({ verdict: "nothingHere" });
    expect(compareBackup(r, { facts: null, stored: { junk: true } })).toEqual({ verdict: "hereWontOpen" });
  });
});
