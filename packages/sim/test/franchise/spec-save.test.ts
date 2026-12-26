// Spec-derived tests for M4 milestone H, the sim side (docs/specs/m4-franchise-core.md, "State,
// save and worker API (H)", criteria H1 to H4; docs/DECISIONS.md, "Franchise save and worker API").
// Written from the spec. The implementation was read only for how to call it.
//
// - H1: the state at every phase the criterion names round-trips through the load path (JSON
//   text, the schema, restoreFranchise) unchanged, and the next step from the loaded state equals
//   the next step of the unsaved run. Running every checkpoint on to the champion is the heavy
//   file's (test/franchise/spec-save.heavy.test.ts).
// - H2: damaged saves and unknown schema versions get a typed reason; nothing is dropped or
//   defaulted; saves that parse but don't hang together are refused (badSave).
// - H3: nothing derived is stored, and an extra key anywhere fails to load.
// - H4 (sim side): a save loads under any build; only the game in progress restarts, and says so.
// - The game in progress ends on every route to final and on abandon; trading answers
//   gameInProgress while it is set.
// - E6 by construction: every game of the franchise is played with the kit from its stored
//   settings, and the user's title game with its neutral-site copy.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseBuild, FranchiseData, FranchiseLoad, FranchiseLoadCheck, FranchiseResult, FranchiseState, UserGameInProgress } from "../../../shared/src/franchise";
import { jerseyNumberAllowed } from "../../../shared/src/engine";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  abandonUserGame,
  beginUserGame,
  currentUserGame,
  evaluateTrade,
  franchiseKit,
  proposeTrade,
  restoreFranchise,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  tradeWindow,
} from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import type { Rng } from "../../src/rng";
import { deepFreeze, errorCode, shippedData, value } from "./spec-support";
import {
  acceptedOffer,
  at,
  BUILD_A,
  champion,
  finishUserGame,
  H_PARTIAL_ANSWERS,
  H_TARGET_INDEXES,
  H_SEED,
  H_SLOT,
  H_USER,
  load,
  objectsIn,
  oneObjectPerShape,
  OTHER_BUILDS,
  referenceRun,
  startUserGamePartly,
  steps,
  titleRoundOf,
  userWeek,
} from "./spec-save-support";

interface Call {
  readonly setup: GameSetup;
  readonly kit: GameKit;
  readonly record: GameRecord;
}
const spy = vi.hoisted(() => ({ calls: [] as Call[] }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      const record = actual.playGame(setup, kit, rng);
      spy.calls.push({ setup, kit, record });
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

const data: FranchiseData = shippedData();
const STEPS = steps();
/** ref[0] is the new franchise, ref[i] the state after step i (STEPS[i - 1]). */
let ref: FranchiseState[];
let refCalls: Call[];
const IDX = {
  created: 0,
  targets: 1,
  midDraft: 2,
  drafted: 3,
  betweenWeeks: 4,
  afterTrade: 5,
  midWeek: 6,
  inProgress: 7,
  handedIn: 8,
  weekDone: 9,
  playoffs: 10,
  playoffsRound2: 11,
  complete: 12,
} as const;

beforeAll(() => {
  spy.calls = [];
  ref = referenceRun(data).map((s) => deepFreeze(s));
  refCalls = spy.calls;
});

const S = (k: keyof typeof IDX): FranchiseState => ref[IDX[k]] as FranchiseState;
/** A copy without one key. */
const omit = (o: object, k: string): Record<string, unknown> => {
  const c: Record<string, unknown> = { ...(o as Record<string, unknown>) };
  delete c[k];
  return c;
};
const json = (s: FranchiseState): Record<string, unknown> => JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
const noGame = (s: FranchiseState): boolean => s.userGameInProgress === undefined || s.userGameInProgress === null;
const held = (s: FranchiseState): UserGameInProgress => {
  if (noGame(s)) throw new Error("no game in progress");
  return s.userGameInProgress as UserGameInProgress;
};
const userGameId = (s: FranchiseState): string => (value(currentUserGame(s, data)) as { gameId: string }).gameId;

/** Parses and restores raw JSON under BUILD_A: the reason it was refused, or null when it loaded. */
function refusal(raw: unknown): string | null {
  const parsed = parseFranchiseSave(raw);
  if (!parsed.ok) return parsed.reason;
  const r = restoreFranchise(parsed.state, data, BUILD_A);
  return r.ok ? null : r.error.code;
}

/** A shape-valid save that doesn't hang together: it parses, and restoreFranchise refuses it with badSave. */
function expectBadSave(raw: Record<string, unknown>): void {
  const parsed = parseFranchiseSave(raw);
  expect(parsed.ok, parsed.ok ? "" : parsed.message).toBe(true);
  if (!parsed.ok) return;
  const input = deepFreeze(parsed.state);
  const r = restoreFranchise(input, data, BUILD_A);
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.error.code).toBe("badSave");
    expect(r.error.code === "badSave" ? r.error.reason.length : 0).toBeGreaterThan(0);
  }
}

// ---------------------------------------------------------------- the reference run itself

describe("the scripted franchise reaches every phase H1 names", () => {
  it("mid-draft with targets, between weeks, mid-week, user game in progress, playoffs, complete", () => {
    expect(ref).toHaveLength(STEPS.length + 1);
    const mid = S("midDraft");
    expect(mid.phase).toBe("draft");
    expect(mid.draft.picks.length).toBe(400);
    expect(mid.draft.targets).toHaveLength(H_TARGET_INDEXES.length);
    const drafted = new Set(mid.draft.picks.map((p) => p.playerId));
    // Some targets taken (they stay in the list), some not.
    expect(mid.draft.targets.some((t) => drafted.has(t))).toBe(true);
    expect(mid.draft.targets.some((t) => !drafted.has(t))).toBe(true);
    expect(mid.settings).toMatchObject({ userTeam: H_USER, draftSlot: H_SLOT, standouts: true, closeCalls: false });
    expect(S("drafted").phase).toBe("regularSeason");
    expect(S("betweenWeeks").season.results.length).toBeGreaterThan(0);
    expect(S("afterTrade").trades).toHaveLength(1);
    const week = userWeek(S("midWeek"));
    expect(S("midWeek").season.results.filter((r) => r.week === week)).toHaveLength(1);
    expect(held(S("inProgress")).log).toHaveLength(H_PARTIAL_ANSWERS);
    expect(held(S("inProgress")).build).toEqual(BUILD_A);
    expect(noGame(S("handedIn"))).toBe(true);
    expect(S("playoffs").phase).toBe("playoffs");
    expect(S("playoffsRound2").season.playoffs.results.length).toBeGreaterThan(0);
    expect(S("complete").phase).toBe("complete");
    expect(champion(S("complete"))).not.toBeNull();
    expect(S("created").seed).toBe(H_SEED);
  });
});

// ---------------------------------------------------------------- H1

describe("H1: the state round-trips at every phase and the next step is the same", () => {
  it.each(STEPS.map((st, i) => [i, st.name] as const))("checkpoint %i (%s): load gives the same state", (i) => {
    const s = ref[i + 1] as FranchiseState;
    const loaded = load(s, data, BUILD_A);
    expect(loaded.state).toEqual(s);
    expect(loaded.userGame).toBe(noGame(s) ? "none" : "kept");
  });

  // Locked 1: "Same seed, same data and same user decisions give the same franchise, byte for byte."
  // A franchise saved and loaded is the same seed, data and decisions as the unsaved one.
  it.each(STEPS.map((st, i) => [i, st.name] as const))("Locked 1, checkpoint %i (%s): the loaded state is byte for byte the unsaved one", (i) => {
    const s = ref[i + 1] as FranchiseState;
    expect(JSON.stringify(load(s, data, BUILD_A).state)).toBe(JSON.stringify(s));
  });

  it.each(STEPS.slice(1).map((st, i) => [i + 1, st.name] as const))("from the saved checkpoint before step %i (%s), the step gives the unsaved state", (i) => {
    const before = ref[i] as FranchiseState;
    const after = ref[i + 1] as FranchiseState;
    const next = (STEPS[i] as (typeof STEPS)[number]).run(load(before, data, BUILD_A).state, data, BUILD_A);
    expect(next).toEqual(after);
  });

  it("the new franchise itself round-trips", () => {
    expect(load(S("created"), data, BUILD_A)).toEqual({ state: S("created"), userGame: "none", warnings: [] });
  });
});

// ---------------------------------------------------------------- H2

describe("H2: damaged saves and unknown versions are refused with a typed reason", () => {
  it("anything that is not an object is damaged", () => {
    for (const raw of [null, undefined, 1, "save", [], [json(S("complete"))], true]) {
      const r = parseFranchiseSave(raw);
      expect(r.ok, String(raw)).toBe(false);
      if (!r.ok) expect(r.reason).toBe("damaged");
    }
  });

  it("an unknown schemaVersion is unknownVersion and names the version; the save is left as it was", () => {
    for (const v of [0, 2, 3, 99]) {
      const raw = deepFreeze({ ...json(S("complete")), schemaVersion: v });
      const text = JSON.stringify(raw);
      const r = parseFranchiseSave(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.reason).toBe("unknownVersion");
        expect(r.reason === "unknownVersion" ? r.schemaVersion : null).toBe(v);
        expect(r.message.length).toBeGreaterThan(0);
      }
      expect(JSON.stringify(raw)).toBe(text);
    }
  });

  it("a missing or non-number schemaVersion is refused with a typed reason", () => {
    const noVersion = omit(json(S("complete")), "schemaVersion");
    for (const raw of [noVersion, { ...json(S("complete")), schemaVersion: "1" }, { ...json(S("complete")), schemaVersion: null }]) {
      const r = parseFranchiseSave(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(["damaged", "unknownVersion"]).toContain(r.reason);
    }
  });

  it("every stored top-level key is required: dropping any one is damaged, never defaulted", () => {
    const base = json(S("inProgress"));
    const optional = new Set(["userGameInProgress", "createdWith", "lastBuild", "lines", "linesFrom"]);
    for (const k of Object.keys(base)) {
      if (optional.has(k)) continue;
      const rest = omit(base, k);
      const r = parseFranchiseSave(rest);
      expect(r.ok, k).toBe(false);
      if (!r.ok) expect(r.reason, k).toBe(k === "schemaVersion" ? r.reason : "damaged");
    }
  });

  it("nested keys with an obvious default are required too (nothing defaulted)", () => {
    const paths: (string | number)[][] = [
      ["settings", "standouts"],
      ["settings", "closeCalls"],
      ["settings", "playbook"],
      ["settings", "coachStyles"],
      ["settings", "draftSlot"],
      ["draft", "autoDraft"],
      ["draft", "targets"],
      ["season", "playoffs"],
      ["season", "priorRanks"],
      ["season", "results", 0, "box"],
      ["season", "results", 0, "touchdowns"],
      ["season", "results", 0, "overtime"],
      ["season", "results", 0, "digest"],
      ["season", "results", 0, "box", "home", "byPeriod"],
      ["trades", 0, "answer"],
      ["trades", 0, "week"],
      ["userGameInProgress", "log"],
      ["userGameInProgress", "build"],
      ["userGameInProgress", "build", "franchiseDataHash"],
      ["players", 0, "skills"],
      ["teams", 0, "division"],
    ];
    for (const p of paths) {
      const raw = json(S("inProgress"));
      const parent = at(raw, p.slice(0, -1)) as Record<string | number, unknown>;
      expect(parent, p.join(".")).toBeDefined();
      delete parent[p[p.length - 1] as string | number];
      expect(parseFranchiseSave(raw).ok, p.join(".")).toBe(false);
    }
    // One of a player's skills missing.
    const raw = json(S("inProgress"));
    const skills = at(raw, ["players", 0, "skills"]) as Record<string, unknown>;
    delete skills[Object.keys(skills)[0] as string];
    expect(parseFranchiseSave(raw).ok).toBe(false);
  });

  it("wrong values are damaged", () => {
    const edits: [string, (raw: Record<string, unknown>) => void][] = [
      ["seed negative", (r) => (r["seed"] = -1)],
      ["seed a string", (r) => (r["seed"] = "7601")],
      ["seed fractional", (r) => (r["seed"] = 1.5)],
      ["unknown phase", (r) => (r["phase"] = "offseason")],
      ["rating 100", (r) => ((at(r, ["players", 0, "ratings"]) as Record<string, number>)["speed"] = 100)],
      ["rating fractional", (r) => ((at(r, ["players", 0, "ratings"]) as Record<string, number>)["speed"] = 50.5)],
      ["unknown position", (r) => ((at(r, ["players", 0]) as Record<string, unknown>)["position"] = "QBX")],
      ["negative score", (r) => ((at(r, ["season", "results", 0, "score"]) as Record<string, number>)["home"] = -3)],
      ["bad digest", (r) => ((at(r, ["season", "results", 0]) as Record<string, unknown>)["digest"] = "xyz")],
      ["playedBy unknown", (r) => ((at(r, ["season", "results", 0]) as Record<string, unknown>)["playedBy"] = "ghost")],
      ["picked by a robot", (r) => ((at(r, ["draft", "picks", 0]) as Record<string, unknown>)["by"] = "robot")],
      ["pick 0", (r) => ((at(r, ["draft", "picks", 0]) as Record<string, unknown>)["overallPick"] = 0)],
      ["no teams", (r) => (r["teams"] = [])],
      ["empty team id", (r) => ((at(r, ["teams", 0]) as Record<string, unknown>)["id"] = "")],
      ["schedule kind unknown", (r) => ((at(r, ["season", "schedule", 0]) as Record<string, unknown>)["kind"] = "preseason")],
      ["trade answer not accepted", (r) => ((at(r, ["trades", 0, "answer"]) as Record<string, unknown>)["code"] = "valueTooLow")],
      ["empty trade", (r) => ((at(r, ["trades", 0]) as Record<string, unknown>)["give"] = [])],
      ["bad answer in the log", (r) => ((at(r, ["userGameInProgress", "log", 0]) as Record<string, unknown>)["seq"] = "one")],
      ["empty build hash", (r) => ((at(r, ["userGameInProgress", "build"]) as Record<string, unknown>)["codeHash"] = "")],
      ["settings a string", (r) => (r["settings"] = "default")],
    ];
    for (const [name, edit] of edits) {
      const raw = json(S("inProgress"));
      edit(raw);
      const r = parseFranchiseSave(raw);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.reason, name).toBe("damaged");
    }
  });

  it("a good save parses to exactly the JSON given: nothing dropped or added", () => {
    for (const s of [S("midDraft"), S("inProgress"), S("complete")]) {
      const raw = json(s);
      const r = parseFranchiseSave(raw);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.state).toStrictEqual(raw);
    }
    // The optional keys stay absent when absent (not defaulted to null or a build).
    const noCreated = omit(json(S("complete")), "createdWith");
    const r = parseFranchiseSave(noCreated);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect("createdWith" in r.state).toBe(false);
      expect("userGameInProgress" in r.state).toBe(false);
    }
  });
});

describe("H2: saves that parse but don't hang together are refused (badSave)", () => {
  it("the controls load", () => {
    for (const k of ["midDraft", "inProgress", "complete", "afterTrade"] as const) expect(refusal(json(S(k))), k).toBeNull();
  });

  it("a player on two rosters", () => {
    const raw = json(S("inProgress"));
    const rosters = raw["rosters"] as Record<string, string[]>;
    (rosters["T00"] as string[]).push((rosters["T01"] as string[])[0] as string);
    expectBadSave(raw);
    // Two rosters swapping one entry each way (counts stay 53) is still a player on two rosters.
    const raw2 = json(S("inProgress"));
    const r2 = raw2["rosters"] as Record<string, string[]>;
    (r2["T00"] as string[])[0] = (r2["T01"] as string[])[0] as string;
    expectBadSave(raw2);
  });

  it("a result for an unscheduled game, or one that doesn't match its game", () => {
    const raw = json(S("inProgress"));
    ((raw["season"] as { results: Record<string, unknown>[] }).results[0] as Record<string, unknown>)["gameId"] = "no-such-game";
    expectBadSave(raw);
    const wrongWeek = json(S("inProgress"));
    const r0 = (wrongWeek["season"] as { results: Record<string, unknown>[] }).results[0] as Record<string, unknown>;
    r0["week"] = (r0["week"] as number) + 1;
    expectBadSave(wrongWeek);
    const swapped = json(S("inProgress"));
    const r1 = (swapped["season"] as { results: Record<string, unknown>[] }).results[0] as Record<string, unknown>;
    [r1["home"], r1["away"]] = [r1["away"], r1["home"]];
    expectBadSave(swapped);
  });

  it("a playoff result for no playoff game", () => {
    const raw = json(S("complete"));
    ((raw["season"] as { playoffs: { results: Record<string, unknown>[] } }).playoffs.results[0] as Record<string, unknown>)["gameId"] = "no-such-playoff-game";
    expectBadSave(raw);
  });

  it("a trade naming a missing player or a team not in the league", () => {
    for (const side of ["give", "get"] as const) {
      const raw = json(S("inProgress"));
      ((raw["trades"] as Record<string, string[]>[])[0] as Record<string, string[]>)[side] = ["P9999"];
      expectBadSave(raw);
    }
    const raw = json(S("inProgress"));
    ((raw["trades"] as Record<string, unknown>[])[0] as Record<string, unknown>)["partner"] = "T99";
    expectBadSave(raw);
  });

  it("a game in progress that isn't the user's open game", () => {
    const s = S("inProgress");
    const user = s.settings.userTeam;
    const week = userWeek(s);
    const otherThisWeek = s.season.schedule.find((g) => g.week === week && g.home !== user && g.away !== user && !s.season.results.some((r) => r.gameId === g.id));
    const userLater = s.season.schedule.find((g) => g.week > week && (g.home === user || g.away === user));
    const userEarlier = s.season.schedule.find((g) => g.week < week && (g.home === user || g.away === user));
    for (const gameId of [otherThisWeek?.id, userLater?.id, userEarlier?.id, "no-such-game"]) {
      expect(gameId).toBeDefined();
      const raw = json(s);
      (raw["userGameInProgress"] as Record<string, unknown>)["gameId"] = gameId;
      expectBadSave(raw);
    }
    // In the draft, and after the title game, there is no open game at all.
    for (const k of ["midDraft", "complete"] as const) {
      const raw = { ...json(S(k)), userGameInProgress: { gameId: userGameId(s), log: [], build: BUILD_A } };
      expectBadSave(raw);
    }
    // His game after it was handed in (the week still open).
    expectBadSave({ ...json(S("handedIn")), userGameInProgress: { gameId: held(s).gameId, log: [], build: BUILD_A } });
  });

  it("the other ways the parts can disagree", () => {
    const cases: [string, keyof typeof IDX, (raw: Record<string, unknown>) => void][] = [
      ["a roster naming an unknown player", "inProgress", (r) => ((r["rosters"] as Record<string, string[]>)["T03"] as string[]).splice(0, 1, "P9999")],
      ["a drafted player on no roster", "inProgress", (r) => ((r["rosters"] as Record<string, string[]>)["T03"] as string[]).pop()],
      ["a team with no roster", "inProgress", (r) => delete (r["rosters"] as Record<string, unknown>)["T07"]],
      ["a roster for a team not in the league", "midDraft", (r) => ((r["rosters"] as Record<string, string[]>)["T99"] = [])],
      ["a number for a player with no team", "inProgress", (r) => ((r["numbers"] as Record<string, number>)[(at(r, ["players"]) as { id: string }[]).find((p) => !Object.values(r["rosters"] as Record<string, string[]>).flat().includes(p.id))?.id as string] = 12)],
      ["picks out of order", "inProgress", (r) => ((at(r, ["draft", "picks", 0]) as Record<string, unknown>)["overallPick"] = 2)],
      ["a player picked twice", "midDraft", (r) => ((at(r, ["draft", "picks", 1]) as Record<string, unknown>)["playerId"] = (at(r, ["draft", "picks", 0]) as { playerId: string }).playerId)],
      ["phase draft with every pick made", "drafted", (r) => (r["phase"] = "draft")],
      ["the regular season mid-draft", "midDraft", (r) => (r["phase"] = "regularSeason")],
      ["the user's team not in the league", "inProgress", (r) => ((r["settings"] as Record<string, unknown>)["userTeam"] = "T99")],
      ["two players with one id", "midDraft", (r) => ((at(r, ["players", 1]) as Record<string, unknown>)["id"] = (at(r, ["players", 0]) as { id: string }).id)],
      ["two scheduled games with one id", "inProgress", (r) => ((at(r, ["season", "schedule", 1]) as Record<string, unknown>)["id"] = (at(r, ["season", "schedule", 0]) as { id: string }).id)],
      ["a scheduled game naming an unknown team", "inProgress", (r) => ((at(r, ["season", "schedule", 0]) as Record<string, unknown>)["home"] = "T99")],
      ["a target that is no pool player", "midDraft", (r) => (at(r, ["draft", "targets"]) as string[]).push("P9999")],
      ["a draft slot past the last team", "midDraft", (r) => ((r["settings"] as Record<string, unknown>)["draftSlot"] = 33)],
    ];
    for (const [name, k, edit] of cases) {
      const raw = json(S(k));
      edit(raw);
      const why = refusal(raw);
      expect(why, name).not.toBeNull();
      expect(["badSave", "damaged"], name).toContain(why);
    }
  });

  it("refusing a save never changes the state given", () => {
    const raw = json(S("inProgress"));
    (raw["userGameInProgress"] as Record<string, unknown>)["gameId"] = "no-such-game";
    const parsed = parseFranchiseSave(raw);
    if (!parsed.ok) throw new Error(parsed.message);
    const text = JSON.stringify(parsed.state);
    expect(restoreFranchise(deepFreeze(parsed.state), data, BUILD_A).ok).toBe(false);
    expect(JSON.stringify(parsed.state)).toBe(text);
  });
});

// ---------------------------------------------------------------- H3

const DERIVED_KEYS = [
  "standings",
  "standing",
  "seeds",
  "seedings",
  "bracket",
  "summary",
  "summaries",
  "teamSummary",
  "leagueSummaries",
  "overall",
  "overalls",
  "averages",
  "ranks",
  "profile",
  "profiles",
  "style",
  "errorSd",
  "error",
  "gameSeed",
  "gameSeeds",
  "pool",
  "pools",
  "depthChart",
  "tiebreak",
  "tiebreaks",
  "openWeek",
  "openRound",
  "provisional",
  "champion",
  "values",
  "writtenAt",
  "savedAt",
  "createdAt",
  "updatedAt",
  "time",
  "timestamp",
  "date",
  "now",
  "rng",
  "rngState",
  "generator",
  "counter",
  "streams",
];

describe("H3: nothing derived is stored", () => {
  const all = (): FranchiseState[] => [S("midDraft"), S("drafted"), S("inProgress"), S("playoffs"), S("complete")];

  it("the stored keys are exactly the ones the spec lists", () => {
    const top = ["schemaVersion", "seed", "settings", "phase", "teams", "players", "rosters", "numbers", "draft", "season", "trades"];
    for (const s of all()) {
      const keys = Object.keys(json(s)).filter((k) => k !== "userGameInProgress" && k !== "createdWith" && k !== "lastBuild");
      // Season stats (docs/specs/m4-season-stats.md): kept from the first final game on; linesFrom only in an older franchise.
      expect(keys.sort()).toEqual([...top, ...(s.season.results.length > 0 ? ["lines"] : [])].sort());
      expect(Object.keys(s.settings).sort()).toEqual(["closeCalls", "coachStyles", "draftSlot", "playbook", "standouts", "userTeam"]);
      expect(Object.keys(s.draft).sort()).toEqual(["autoDraft", "picks", "slots", "targets"]);
      expect(Object.keys(s.season).sort()).toEqual(["index", "playoffs", "priorRanks", "results", "schedule"]);
      expect(Object.keys(s.season.playoffs).sort()).toEqual(["games", "results"]);
      // A scheduled game has no seed: game seeds are derived (E).
      for (const g of s.season.schedule) expect(Object.keys(g).sort()).toEqual(["away", "home", "id", "kind", "week"]);
      for (const g of s.season.playoffs.games) expect(Object.keys(g).sort()).toEqual(["away", "conference", "home", "id", "round", "week"]);
      for (const r of [...s.season.results, ...s.season.playoffs.results]) expect(Object.keys(r).sort()).toEqual(["away", "box", "digest", "gameId", "home", "overtime", "playedBy", "score", "seed", "touchdowns", "week"]);
      for (const p of s.players) expect(Object.keys(p).sort()).toEqual(["id", "name", "position", "ratings", "skills"]);
    }
    expect(Object.keys(held(S("inProgress"))).sort()).toEqual(["build", "gameId", "log"]);
  });

  it("no derived, clock or generator key anywhere in the saved JSON", () => {
    for (const s of all())
      for (const { path, obj } of objectsIn(json(s))) {
        // Record keys under rosters, numbers, priorRanks and skills are ids and rating names.
        const recordParent = ["rosters", "numbers", "priorRanks", "skills", "ratings"].includes(String(path[path.length - 1]));
        if (recordParent) continue;
        for (const k of Object.keys(obj)) expect(DERIVED_KEYS, `${path.join(".")}.${k}`).not.toContain(k);
      }
  });

  it("no wall-clock time: no date-like string anywhere, and the same steps give byte-identical saves", () => {
    for (const s of all()) expect(JSON.stringify(s)).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    const again = referenceRun(data).slice(0, IDX.betweenWeeks + 1);
    again.forEach((s, i) => expect(JSON.stringify(s)).toBe(JSON.stringify(ref[i])));
  });

  it("the schema is strict: an extra key in any object of the save fails to load", () => {
    const missed: string[] = [];
    let tried = 0;
    // lastBuild (added 2026-11-29) is checked as strictly as the rest.
    for (const s of [S("midDraft"), S("inProgress"), { ...S("complete"), lastBuild: OTHER_BUILDS.codeHash }]) {
      const base = json(s);
      for (const { shape, path } of oneObjectPerShape(base)) {
        const raw = structuredClone(base);
        const obj = at(raw, path) as Record<string, unknown>;
        const first = Object.values(obj)[0];
        // The extra entry looks like its siblings, so only its key is wrong.
        obj["zzExtra"] = first === undefined ? 1 : structuredClone(first);
        tried++;
        if (refusal(raw) === null) missed.push(shape === "" ? "(root)" : shape);
      }
    }
    expect(tried).toBeGreaterThan(30);
    expect([...new Set(missed)]).toEqual([]);
  });
});

// ---------------------------------------------------------------- H4 (sim side)

describe("H4: a save loads under another build; only the game in progress restarts", () => {
  it.each(Object.entries(OTHER_BUILDS))("with a different %s, a franchise with no game in progress loads intact", (_k, build) => {
    for (const k of ["midDraft", "betweenWeeks", "afterTrade", "playoffs", "complete"] as const) {
      const loaded = load(S(k), data, build);
      expect(loaded.userGame, k).toBe("none");
      expect(loaded.state, k).toEqual(S(k));
    }
  });

  it.each(Object.entries(OTHER_BUILDS))("with a different %s, the game in progress restarts from kickoff and the load says so", (_k, build) => {
    const s = S("inProgress");
    const loaded = load(s, data, build);
    expect(loaded.userGame).toBe("restarted");
    expect(loaded.state.userGameInProgress).toEqual({ gameId: held(s).gameId, log: [], build });
    // Everything else is the franchise as saved.
    const rest = omit(loaded.state, "userGameInProgress");
    const saved = omit(s, "userGameInProgress");
    expect(rest).toEqual(saved);
    // Resuming it under that build starts from kickoff.
    const begun = value(beginUserGame(loaded.state, data, build));
    expect(begun.log).toEqual([]);
    expect(begun.game.gameId).toBe(held(s).gameId);
  });

  it("the restarted game plays from kickoff: the same as a fresh start of that game, not the saved half", () => {
    const build = OTHER_BUILDS.codeHash;
    const restarted = finishUserGame(load(S("inProgress"), data, build).state, data, build);
    const fresh = finishUserGame(S("midWeek"), data, build);
    expect(restarted).toEqual(fresh);
    const gameId = held(S("inProgress")).gameId;
    const digest = (s: FranchiseState): string | undefined => s.season.results.find((r) => r.gameId === gameId)?.digest;
    // The kept game (first part by one bot, the rest by another) is a different game.
    expect(digest(S("handedIn"))).toBeDefined();
    expect(digest(restarted)).not.toBe(digest(S("handedIn")));
  });

  it("under the same build the game in progress is kept and resumes where it stopped", () => {
    const loaded = load(S("inProgress"), data, BUILD_A);
    expect(loaded.userGame).toBe("kept");
    expect(value(beginUserGame(loaded.state, data, BUILD_A)).log).toEqual(held(S("inProgress")).log);
    expect(finishUserGame(loaded.state, data, BUILD_A)).toEqual(S("handedIn"));
  });

  it("the build at creation is information only: a save made under another build loads with it unchanged", () => {
    const s = { ...json(S("complete")), createdWith: OTHER_BUILDS.dataHash };
    const parsed = parseFranchiseSave(s);
    if (!parsed.ok) throw new Error(parsed.message);
    const r = value(restoreFranchise(parsed.state, data, BUILD_A));
    expect(r.userGame).toBe("none");
    expect(r.state.createdWith).toEqual(OTHER_BUILDS.dataHash);
    expect(S("created").createdWith).toEqual(BUILD_A);
  });
});

// ---------------------------------------------------------------- the game in progress

describe("the game in progress ends on every route to final, and on abandon", () => {
  const regularSet = (): FranchiseState => S("inProgress");
  const gameId = (): string => held(S("inProgress")).gameId;

  it("handed in through the session", () => {
    expect(noGame(S("handedIn"))).toBe(true);
    expect(S("handedIn").season.results.find((r) => r.gameId === gameId())?.playedBy).toBe("user");
  });

  it("simGame of the user's game", () => {
    const s = value(simFranchiseGame(regularSet(), data, gameId())).state;
    expect(noGame(s)).toBe(true);
    expect(s.season.results.some((r) => r.gameId === gameId())).toBe(true);
  });

  it("simGame of another game keeps it (the control)", () => {
    const s0 = regularSet();
    const user = s0.settings.userTeam;
    const other = s0.season.schedule.find((g) => g.week === userWeek(s0) && g.home !== user && g.away !== user && !s0.season.results.some((r) => r.gameId === g.id));
    const s = value(simFranchiseGame(s0, data, (other as { id: string }).id)).state;
    expect(s.userGameInProgress).toEqual(s0.userGameInProgress);
  });

  it("simWeek with the user's game; without it the game stays in progress", () => {
    expect(noGame(value(simFranchiseWeek(regularSet(), data, { includeUser: true })).state)).toBe(true);
    const without = value(simFranchiseWeek(regularSet(), data, { includeUser: false })).state;
    expect(without.userGameInProgress).toEqual(regularSet().userGameInProgress);
  });

  it("simTo past the week", () => {
    const s = value(simFranchiseTo(regularSet(), data, userWeek(regularSet()) + 1)).state;
    expect(noGame(s)).toBe(true);
    expect(s.season.results.some((r) => r.gameId === gameId())).toBe(true);
  });

  it("abandon: the game is not final, the state loads, and starting again begins from kickoff", () => {
    const s = abandonUserGame(regularSet());
    expect(noGame(s)).toBe(true);
    expect(s.season.results.some((r) => r.gameId === gameId())).toBe(false);
    expect(load(s, data, BUILD_A).userGame).toBe("none");
    const again = value(beginUserGame(s, data, BUILD_A));
    expect(again.log).toEqual([]);
    expect(again.game.gameId).toBe(gameId());
  });

  describe("in the playoffs", () => {
    let p: FranchiseState;
    let pid: string;
    beforeAll(() => {
      // The user's team as a round 1 host: only userTeam is rewritten, the rest is the real playoff state.
      const s = S("playoffs");
      const g = s.season.playoffs.games.find((x) => x.round === 1) as { id: string; home: string };
      const asHost: FranchiseState = { ...s, settings: { ...s.settings, userTeam: g.home } };
      p = startUserGamePartly(asHost, data, BUILD_A);
      pid = g.id;
      expect(held(p).gameId).toBe(pid);
    });

    it("simGame of the user's playoff game", () => {
      expect(noGame(value(simFranchiseGame(p, data, pid)).state)).toBe(true);
    });

    it("the round's run with the user's game; without it the game stays in progress", () => {
      expect(noGame(value(simFranchiseWeek(p, data, { includeUser: true })).state)).toBe(true);
      expect(value(simFranchiseWeek(p, data, { includeUser: false })).state.userGameInProgress).toEqual(p.userGameInProgress);
    });

    it("simTo through the round, and through the title game", () => {
      expect(noGame(value(simFranchiseTo(p, data, data.schedule.weeks + 2)).state)).toBe(true);
      const done = value(simFranchiseTo(p, data, data.schedule.weeks + titleRoundOf(data) + 1)).state;
      expect(done.phase).toBe("complete");
      expect(noGame(done)).toBe(true);
    });

    it("handed in through the session", () => {
      const s = finishUserGame(p, data, BUILD_A);
      expect(noGame(s)).toBe(true);
      expect(s.season.playoffs.results.find((r) => r.gameId === pid)?.playedBy).toBe("user");
    });
  });
});

describe("trading answers gameInProgress while the user's game is in progress", () => {
  it("in an otherwise open window: tradeWindow, evaluateTrade and proposeTrade all say so, nothing changes", () => {
    const open = S("betweenWeeks");
    expect(tradeWindow(open, data)).toBeNull();
    const offer = acceptedOffer(open, data);
    const set = deepFreeze(startUserGamePartly(open, data, BUILD_A));
    const id = held(set).gameId;
    expect(tradeWindow(set, data)).toEqual({ code: "gameInProgress", gameId: id });
    expect(evaluateTrade(set, data, offer).answer).toEqual({ code: "gameInProgress", gameId: id });
    const r = proposeTrade(set, data, offer);
    expect(r.answer).toEqual({ code: "gameInProgress", gameId: id });
    expect(r.state).toEqual(set);
    expect(r.trade).toBeNull();
    // A save of it loads with the game in progress, and trading still answers gameInProgress.
    const loaded = load(set, data, BUILD_A).state;
    expect(tradeWindow(loaded, data)).toEqual({ code: "gameInProgress", gameId: id });
    // Abandoned: the same offer is accepted again.
    expect(proposeTrade(abandonUserGame(set), data, offer).answer.code).toBe("accepted");
  });
});

// ---------------------------------------------------------------- E6 by construction, and the title game

describe("E6 by construction: every game is played with the kit from the stored settings", () => {
  it("every game of the scripted franchise (standouts on, close calls off) used that kit; only the title game its neutral copy", () => {
    const kit = franchiseKit(data, S("created").settings);
    const title = S("complete").season.playoffs.games.find((g) => g.round === titleRoundOf(data)) as { id: string };
    const titleSeed = S("complete").season.playoffs.results.find((r) => r.gameId === title.id)?.seed;
    const headless = refCalls.filter((c) => c.setup.seed !== titleSeed);
    // Every result but the one the user played through the session went through playGame.
    const results = [...S("complete").season.results, ...S("complete").season.playoffs.results];
    expect(refCalls.length).toBeGreaterThanOrEqual(results.filter((r) => r.playedBy === "sim").length);
    for (const c of headless) expect(c.kit).toBe(kit);
    const titleCalls = refCalls.filter((c) => c.setup.seed === titleSeed);
    expect(titleCalls.length).toBeGreaterThan(0);
    for (const c of titleCalls) {
      expect(c.kit).not.toBe(kit);
      expect(c.kit.resolve).toBe(kit.resolve);
      expect(c.kit.data.league.homeField).toMatchObject({ ratingEdge: 0, crowdNoise: 0 });
    }
    expect(kit.closeCalls ?? false).toBe(false);
    // The stored switch took effect: standout plays happen in the franchise's games.
    const standouts = headless.reduce((n, c) => n + c.record.events.filter((e) => e.t === "play" && (e as { standout?: unknown }).standout !== undefined).length, 0);
    expect(standouts).toBeGreaterThan(0);
  });

  it("the stored settings decide the kit: the same game under standouts off differs only by that switch", () => {
    const s = S("betweenWeeks");
    const off: FranchiseState = { ...s, settings: { ...s.settings, standouts: false } };
    const user = s.settings.userTeam;
    const g = s.season.schedule.find((x) => x.week === userWeek(s) && x.home !== user && x.away !== user) as { id: string };
    spy.calls = [];
    value(simFranchiseGame(off, data, g.id));
    value(simFranchiseGame(s, data, g.id));
    const [cOff, cOn] = spy.calls as [Call, Call];
    expect(cOff.kit).toBe(franchiseKit(data, off.settings));
    expect(cOn.kit).toBe(franchiseKit(data, s.settings));
    expect(cOff.kit).not.toBe(cOn.kit);
    expect(cOff.record.events.some((e) => e.t === "play" && (e as { standout?: unknown }).standout !== undefined)).toBe(false);
    // Close calls on in the stored settings: the kit carries them.
    const cc: FranchiseState = { ...s, settings: { ...s.settings, closeCalls: true } };
    spy.calls = [];
    value(simFranchiseGame(cc, data, g.id));
    expect((spy.calls[0] as Call).kit.closeCalls).toBe(true);
  });

  it("the user's regular-season game is handed the franchise's kit", () => {
    const cur = value(currentUserGame(S("midWeek"), data)) as { kit: GameKit };
    expect(cur.kit).toBe(franchiseKit(data, S("midWeek").settings));
    expect(value(beginUserGame(S("midWeek"), data, BUILD_A)).game.kit).toBe(cur.kit);
  });

  it("the user's title game is handed the neutral-site kit, his earlier playoff games the franchise's", () => {
    const s = value(simFranchiseTo(S("playoffs"), data, data.schedule.weeks + titleRoundOf(data))).state;
    const title = s.season.playoffs.games.find((g) => g.round === titleRoundOf(data)) as { id: string; home: string };
    const asFinalist: FranchiseState = { ...s, settings: { ...s.settings, userTeam: title.home } };
    const kit = franchiseKit(data, s.settings);
    expect(kit.data.league.homeField.ratingEdge).not.toBe(0);
    const cur = value(currentUserGame(asFinalist, data)) as { gameId: string; kit: GameKit; gameType: string };
    expect(cur.gameId).toBe(title.id);
    expect(cur.gameType).toBe("postseason");
    expect(cur.kit.data.league.homeField).toMatchObject({ ratingEdge: 0, crowdNoise: 0 });
    expect(cur.kit.resolve).toBe(kit.resolve);
    // Played to the end through the session with that kit, it is accepted and ends the franchise.
    const done = finishUserGame(asFinalist, data, BUILD_A);
    expect(done.phase).toBe("complete");
    expect(done.season.playoffs.results.find((r) => r.gameId === title.id)?.playedBy).toBe("user");
    // A round 1 game is not neutral.
    const p = S("playoffs");
    const r1 = p.season.playoffs.games.find((g) => g.round === 1) as { home: string };
    expect((value(currentUserGame({ ...p, settings: { ...p.settings, userTeam: r1.home } }, data)) as { kit: GameKit }).kit).toBe(kit);
  });
});


// ---------------------------------------------------------------- load checks split by build (spec H, DECISIONS 2026-11-29)

/** Parses (must pass) and restores a save under a build and data. */
function restoreUnder(s: FranchiseState, d: FranchiseData, build: FranchiseBuild): FranchiseResult<FranchiseLoad> {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
  if (!parsed.ok) throw new Error(`schema refused: ${parsed.message}`);
  return restoreFranchise(parsed.state, d, build);
}
const checksOf = (r: FranchiseResult<FranchiseLoad>): FranchiseLoadCheck[] => (r.ok ? [...new Set(r.value.warnings.map((w) => w.check))] : []);
const withBuilds = (s: FranchiseState, createdWith: FranchiseBuild | undefined, lastBuild: FranchiseBuild | undefined): FranchiseState => {
  const out = omit(s, "lastBuild");
  delete out["createdWith"];
  return { ...(out as unknown as FranchiseState), ...(createdWith === undefined ? {} : { createdWith }), ...(lastBuild === undefined ? {} : { lastBuild }) };
};

/** One rostered player of T00 given a number his position may not wear, still unique on the team: a jersey-number rule mismatch. */
function badNumber(s: FranchiseState): FranchiseState {
  const rules = data.game.engine.rules;
  const byId = new Map(s.players.map((p) => [p.id, p]));
  const ids = s.rosters["T00"] as readonly string[];
  const worn = new Set(ids.map((id) => s.numbers[id]));
  for (const id of ids) {
    const pos = (byId.get(id) as { position: string }).position;
    for (let n = 0; n <= 99; n++) if (!worn.has(n) && !jerseyNumberAllowed(rules, pos, n)) return { ...s, numbers: { ...s.numbers, [id]: n } };
  }
  throw new Error("no illegal free number");
}

/** T00's kicker and T01's punter swap teams (numbers kept unique): both rosters fall outside the position limits. */
function badLimits(s: FranchiseState): FranchiseState {
  const byId = new Map(s.players.map((p) => [p.id, p]));
  const of = (t: string, pos: string): string => (s.rosters[t] as readonly string[]).find((id) => byId.get(id)?.position === pos) as string;
  const k = of("T00", "K");
  const p = of("T01", "P");
  const swap = (t: string, out: string, inn: string): string[] => (s.rosters[t] as readonly string[]).map((id) => (id === out ? inn : id));
  const rosters = { ...s.rosters, T00: swap("T00", k, p), T01: swap("T01", p, k) };
  const numbers = { ...s.numbers };
  const rules = data.game.engine.rules;
  for (const [id, team] of [[p, "T00"], [k, "T01"]] as const) {
    const worn = new Set(rosters[team].filter((x) => x !== id).map((x) => numbers[x]));
    if (worn.has(numbers[id] as number)) {
      const pos = (byId.get(id) as { position: string }).position;
      const free = Array.from({ length: 100 }, (_, n) => n).find((n) => !worn.has(n) && jerseyNumberAllowed(rules, pos, n));
      numbers[id] = free as number;
    }
  }
  return { ...s, rosters, numbers };
}

/** playoffs.json with other first-round pairs: a bracket stored under the shipped rule no longer re-derives. */
function otherBracketData(): FranchiseData {
  const [r1, ...rest] = data.playoffs.rounds;
  if (r1 === undefined || r1.pairing !== "fixed") throw new Error("round 1 is not fixed pairs");
  return { ...data, playoffs: { ...data.playoffs, rounds: [{ ...r1, pairs: [[2, 6], [3, 7], [4, 5]] }, ...rest] } };
}

describe("load checks: structural always refuse, rule-dependent ones refuse only under the save's own build", () => {
  const B = OTHER_BUILDS.codeHash;

  it("the controls: the real saves load with no warnings under their own build and under another", () => {
    for (const k of ["afterTrade", "playoffsRound2", "complete"] as const) {
      for (const build of [BUILD_A, B]) {
        const r = restoreUnder(S(k), data, build);
        expect(r.ok, k).toBe(true);
        if (r.ok) expect(r.value.warnings, k).toEqual([]);
      }
    }
  });

  it("a jersey number outside its position's range: refused under the save's build, a jerseyNumbers warning under another, and the franchise plays on", () => {
    const bad = badNumber(S("afterTrade"));
    const same = restoreUnder(bad, data, BUILD_A);
    expect(errorCode(same)).toBe("badSave");
    const other = restoreUnder(bad, data, B);
    expect(other.ok).toBe(true);
    expect(checksOf(other)).toEqual(["jerseyNumbers"]);
    if (!other.ok) return;
    for (const w of other.value.warnings) expect(w.reason.length).toBeGreaterThan(0);
    expect(other.value.state).toEqual(bad);
    const next = value(simFranchiseWeek(other.value.state, data, { includeUser: true })).state;
    expect(next.season.results.length).toBeGreaterThan(bad.season.results.length);
  });

  it("rosters outside the position limits: refused under the save's build, a positionLimits warning under another", () => {
    const bad = badLimits(S("afterTrade"));
    expect(errorCode(restoreUnder(bad, data, BUILD_A))).toBe("badSave");
    const other = restoreUnder(bad, data, B);
    expect(other.ok).toBe(true);
    expect(checksOf(other)).toContain("positionLimits");
    if (other.ok) expect(other.value.warnings.filter((w) => w.check === "positionLimits").length).toBeGreaterThanOrEqual(2);
  });

  it("playoffs.json changed (other first-round pairs): a playoffBracket warning under another build, and the playoffs play on to a champion", () => {
    const changed = otherBracketData();
    const s = S("playoffsRound2");
    const other = restoreUnder(s, changed, B);
    expect(other.ok).toBe(true);
    expect(checksOf(other)).toEqual(["playoffBracket"]);
    if (!other.ok) return;
    const done = value(simFranchiseTo(other.value.state, changed, changed.schedule.weeks + titleRoundOf(changed) + 1)).state;
    expect(done.phase).toBe("complete");
    expect(champion(done)).not.toBeNull();
  });

  it("the same playoffs.json change with the save last written under this build is refused", () => {
    const s = withBuilds(S("playoffsRound2"), BUILD_A, B);
    expect(errorCode(restoreUnder(s, otherBracketData(), B))).toBe("badSave");
    // And written under A, loaded under B: a warning, not a refusal.
    expect(restoreUnder(withBuilds(S("playoffsRound2"), BUILD_A, BUILD_A), otherBracketData(), B).ok).toBe(true);
  });

  it("structural problems refuse under any build", () => {
    const raw = json(S("afterTrade"));
    const rosters = raw["rosters"] as Record<string, string[]>;
    (rosters["T00"] as string[])[0] = (rosters["T01"] as string[])[0] as string;
    for (const build of [BUILD_A, B, OTHER_BUILDS.dataHash, OTHER_BUILDS.franchiseDataHash]) {
      const parsed = parseFranchiseSave(raw);
      if (!parsed.ok) throw new Error(parsed.message);
      expect(errorCode(restoreFranchise(parsed.state, data, build))).toBe("badSave");
    }
    // A result for no stored game, under another build.
    const r2 = json(S("afterTrade"));
    ((r2["season"] as { results: Record<string, unknown>[] }).results[0] as Record<string, unknown>)["gameId"] = "no-such-game";
    const p2 = parseFranchiseSave(r2);
    if (!p2.ok) throw new Error(p2.message);
    expect(errorCode(restoreFranchise(p2.state, data, B))).toBe("badSave");
  });
});

describe("lastBuild decides, else createdWith", () => {
  const B = OTHER_BUILDS.codeHash;

  it("created under A, last saved under B, then damaged: refused under B, a warning under A", () => {
    const s = withBuilds(badNumber(S("afterTrade")), BUILD_A, B);
    expect(errorCode(restoreUnder(s, data, B))).toBe("badSave");
    expect(checksOf(restoreUnder(s, data, BUILD_A))).toEqual(["jerseyNumbers"]);
  });

  it("an old save without lastBuild: createdWith decides", () => {
    const s = withBuilds(badNumber(S("afterTrade")), BUILD_A, undefined);
    expect("lastBuild" in s).toBe(false);
    expect(errorCode(restoreUnder(s, data, BUILD_A))).toBe("badSave");
    expect(checksOf(restoreUnder(s, data, B))).toEqual(["jerseyNumbers"]);
  });

  it("an old save without lastBuild still loads, unchanged, with no lastBuild added", () => {
    for (const k of ["midDraft", "inProgress", "complete"] as const) {
      const s = withBuilds(S(k), BUILD_A, undefined);
      for (const build of [BUILD_A, B]) {
        const r = restoreUnder(s, data, build);
        expect(r.ok, k).toBe(true);
        if (!r.ok) continue;
        expect(r.value.warnings).toEqual([]);
        expect("lastBuild" in r.value.state).toBe(false);
      }
    }
  });

  it("lastBuild round-trips and is refused when damaged", () => {
    const s = withBuilds(S("complete"), BUILD_A, B);
    expect(load(s, data, B).state.lastBuild).toEqual(B);
    const raw = json(s);
    (raw["lastBuild"] as Record<string, unknown>)["codeHash"] = "";
    expect(parseFranchiseSave(raw).ok).toBe(false);
    const raw2 = json(s);
    delete (raw2["lastBuild"] as Record<string, unknown>)["dataHash"];
    expect(parseFranchiseSave(raw2).ok).toBe(false);
  });
});

describe("unsafe own keys anywhere in the raw save are damaged, with a path", () => {
  /** Puts an own key (as JSON.parse would make it) on the object at path. */
  const plant = (raw: Record<string, unknown>, path: (string | number)[], key: string): void => {
    const obj = path.length === 0 ? raw : (at(raw, path) as object);
    Object.defineProperty(obj, key, { value: { x: 1 }, enumerable: true, configurable: true, writable: true });
  };
  const places: (string | number)[][] = [
    [],
    ["settings"],
    ["players", 0],
    ["players", 0, "skills"],
    ["players", 1500, "ratings"],
    ["rosters"],
    ["numbers"],
    ["season", "priorRanks"],
    ["season", "results", 0, "box", "home"],
    ["season", "schedule", 3],
    ["trades", 0, "answer"],
    ["userGameInProgress", "log", 0],
    ["userGameInProgress", "build"],
  ];

  it.each(["__proto__", "constructor", "prototype"])("%s", (key) => {
    for (const p of places) {
      const raw = json(S("inProgress"));
      plant(raw, p, key);
      expect(Object.hasOwn(p.length === 0 ? raw : (at(raw, p) as object), key)).toBe(true);
      const r = parseFranchiseSave(raw);
      expect(r.ok, p.join(".")).toBe(false);
      if (r.ok) continue;
      expect(r.reason).toBe("damaged");
      expect(r.message, p.join(".")).toContain([...p, key].join("."));
    }
  });

  it("a __proto__ key from JSON text, inside a player's skills", () => {
    const text = JSON.stringify(S("inProgress")).replace('"skills":{', '"skills":{"__proto__":{"polluted":true},');
    const raw: unknown = JSON.parse(text);
    const r = parseFranchiseSave(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("damaged");
      expect(r.message).toContain("players.0.skills.__proto__");
    }
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});

describe("errors stay typed", () => {
  it("beginUserGame in the draft is a typed error", () => {
    expect(errorCode(beginUserGame(S("midDraft"), data, BUILD_A))).not.toBeNull();
  });
});
