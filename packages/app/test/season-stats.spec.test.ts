// M4 season stats through the worker's FranchiseSession (docs/specs/m4-season-stats.md): S1.1, a full
// season with one played game, one on Auto and the rest simmed, against a separate counter over every
// final record; S1.2, the playoffs; S2.4, the two stats messages at each stage. The rest of S1 is packages/sim/test/franchise/season-stats.test.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { SEASON_LINE_COLUMNS, SEASON_LINE_GROUPS } from "@clipboard-football/shared";
import type { FranchiseData, FranchiseState, TrainingState } from "@clipboard-football/shared";
import type { GameKit, GameRecord, GameSetup } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { aiProjectPick, leagueLeaders, teamSeasonStats } from "@clipboard-football/sim";
import { beforeStats, expectedLines, type SeenGame } from "../../sim/test/franchise/season-stats-support";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { scriptedAnswer } from "./support";

const spy = vi.hoisted(() => ({ simmed: [] as SeenGame[], played: [] as SeenGame[] }));
// Every simmed franchise game goes through playFranchiseGame, with M5's rotation and injuries (a new franchise has both) or without.
vi.mock("../../sim/src/franchise/loop", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../sim/src/franchise/loop")>();
  return {
    ...actual,
    playFranchiseGame: (state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit): GameRecord => {
      const record = actual.playFranchiseGame(state, data, setup, kit);
      spy.simmed.push({ setup, record, state });
      return record;
    },
  };
});
vi.mock("@clipboard-football/sim", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@clipboard-football/sim")>();
  return {
    ...actual,
    completeCurrentUserGame: (state: FranchiseState, data: FranchiseData, record: GameRecord) => {
      const cur = actual.currentUserGame(state, data);
      if (cur.ok && cur.value !== null) spy.played.push({ setup: cur.value.setup, record, state });
      return actual.completeCurrentUserGame(state, data, record);
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

const data = loadFranchise();
const WEEKS = data.schedule.weeks;
const prep = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

class Ui {
  private readonly sent: FromWorker[] = [];
  readonly fs = new FranchiseSession(prep, (m) => this.sent.push(structuredClone(m)));

  ask<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Extract<FranchiseReply, { op: O }> {
    const msg = structuredClone({ t: "franchise" as const, req });
    if (!isToWorker(msg)) throw new Error(`the worker would drop ${JSON.stringify(req).slice(0, 200)}`);
    this.fs.handle(msg.req);
    const m = this.sent.at(-1);
    if (!isFromWorker(m) || m.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(m).slice(0, 300)}`);
    return m.res as Extract<FranchiseReply, { op: O }>;
  }

  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }

  /** Plays the user's open game out. `auto`: the worker answers every defense call. Returns how many it answered. */
  play(auto: boolean): number {
    let byAuto = 0;
    let r = this.ask({ op: "startUserGame" }, "userGame");
    while (r.request !== null) {
      const { request } = r;
      const theirs = auto && request.kind === "defenseCall";
      if (theirs) byAuto++;
      r = this.ask(theirs ? { op: "autoAnswerUserGame", seq: request.seq } : { op: "answerUserGame", answer: scriptedAnswer(request, 3) }, "userGame");
    }
    return byAuto;
  }

  /** Plays the open week's other games, or the whole week's when his team rests. */
  restOfWeek(): void {
    this.ask({ op: "simWeek", includeUser: false }, "sim");
  }
}

const ui = new Ui();
let userWeeks: number[];
let autoAnswers: number;
let regular: FranchiseState;
let drafted: FranchiseState;
let midSeason: FranchiseState;

beforeAll(() => {
  ui.ask({ op: "create", seed: 9203, userTeam: "T04", draftSlot: 9, standouts: true, closeCalls: true }, "opened");
  ui.ask({ op: "setAutoDraft", on: true }, "draft");
  ui.ask({ op: "runDraft", through: "end" }, "draft");
  drafted = ui.state;
  userWeeks = ui.state.season.schedule.filter((g) => g.home === "T04" || g.away === "T04").map((g) => g.week);
  // Named, so all 32 teams train and the training state keeps the user's own player lines too.
  ui.ask({ op: "setProject", playerId: aiProjectPick(ui.state, data, "T04")?.playerId ?? null }, "training");
  // Week 1: played, his game last. Week 2: on Auto, his game first.
  ui.restOfWeek();
  ui.play(false);
  autoAnswers = ui.play(true);
  ui.restOfWeek();
  ui.ask({ op: "simTo", week: 5 }, "sim");
  midSeason = ui.state;
  ui.ask({ op: "simTo", week: WEEKS + 1 }, "sim");
  regular = ui.state;
});

describe("S1.1: one played game, one on Auto, the rest simmed", () => {
  it("every player's lines equal the separate counter over playerBoxScore, starts included", () => {
    expect(userWeeks.slice(0, 2)).toEqual([1, 2]);
    expect(autoAnswers).toBeGreaterThan(20);
    expect(regular.season.results.filter((r) => r.playedBy === "user").map((r) => r.week)).toEqual([1, 2]);
    expect(spy.played).toHaveLength(2);
    expect(spy.simmed).toHaveLength(270);
    expect(regular.lines).toEqual(expectedLines([...spy.played, ...spy.simmed], data));
    expect(regular.linesFrom).toBeUndefined();
  });

  it("a new franchise has rotation, injuries and training on, and its training lines agree: every game counted once", () => {
    expect(regular.settings.roster).toEqual({ depth: true, rotation: true, injuries: true });
    expect(regular.injuries?.length ?? 0).toBeGreaterThan(50);
    const games = regular.training?.lines ?? [];
    expect(games).toHaveLength(17);
    const sum = (id: string, group: "passing" | "rushing" | "receiving", stat: string): number =>
      games.reduce((n, g) => n + ((g.players[id]?.[group] as Record<string, number> | undefined)?.[stat] ?? 0), 0);
    // No trades were made, so a player's season is all with the user's team.
    let compared = 0;
    for (const id of regular.rosters["T04"] ?? []) {
      const [pass = [], rush = [], catches = []] = regular.lines?.[id]?.totals ?? [];
      expect([pass[1] ?? 0, pass[2] ?? 0], id).toEqual([sum(id, "passing", "attempts"), sum(id, "passing", "yards")]);
      expect([rush[0] ?? 0, rush[1] ?? 0], id).toEqual([sum(id, "rushing", "attempts"), sum(id, "rushing", "yards")]);
      expect([catches[1] ?? 0, catches[2] ?? 0], id).toEqual([sum(id, "receiving", "catches"), sum(id, "receiving", "yards")]);
      if (pass.length + rush.length + catches.length > 0) compared++;
    }
    expect(compared).toBeGreaterThan(8);
  });

  it("a game in progress, quit, adds nothing", () => {
    const one = new Ui();
    one.ask({ op: "create", seed: 9203, userTeam: "T04", draftSlot: 9, standouts: true, closeCalls: true }, "opened");
    one.ask({ op: "setAutoDraft", on: true }, "draft");
    one.ask({ op: "runDraft", through: "end" }, "draft");
    let r = one.ask({ op: "startUserGame" }, "userGame");
    for (let i = 0; i < 30 && r.request !== null; i++) r = one.ask({ op: "answerUserGame", answer: scriptedAnswer(r.request, 3) }, "userGame");
    expect(one.state.lines).toBeUndefined();
    one.ask({ op: "abandonUserGame" }, "season");
    expect(one.state.lines).toBeUndefined();
  });
});

describe("S1.2: the playoffs", () => {
  it("leave lines byte-identical", () => {
    ui.ask({ op: "simTo", week: WEEKS + data.playoffs.rounds.length + 2 }, "sim");
    expect(ui.state.phase).toBe("complete");
    expect(JSON.stringify(ui.state.lines)).toBe(JSON.stringify(regular.lines));
  });
});

describe("S2.4: the leaders and teamStats messages", () => {
  /** Opens a save and asks both messages, checking that the save is the same before and after. */
  function read(save: FranchiseState): { ui: Ui; leaders: Extract<FranchiseReply, { op: "leaders" }> } {
    const one = new Ui();
    one.ask({ op: "load", save }, "opened");
    const before = JSON.stringify(one.ask({ op: "save" }, "saved").save);
    const held = one.state;
    const leaders = one.ask({ op: "leaders" }, "leaders");
    expect(leaders).toEqual({ op: "leaders", ...leagueLeaders(held) });
    for (const { id } of held.teams) {
      const got = one.ask({ op: "teamStats", teamId: id }, "teamStats");
      const want = teamSeasonStats(held, id);
      expect(want.ok && { op: "teamStats", ...want.value }).toEqual(got);
      expect([got.from, got.kept]).toEqual([leaders.from, leaders.kept]);
      // Every stored number, under its name, for exactly the team's players who have a line.
      expect(Object.keys(got.players)).toEqual((held.rosters[id] ?? []).filter((p) => held.lines?.[p] !== undefined));
      for (const [p, line] of Object.entries(got.players)) {
        const stored = held.lines?.[p];
        expect(line.starts).toBe(stored?.starts);
        SEASON_LINE_GROUPS.forEach((g, i) => {
          const xs = stored?.totals[i] ?? [];
          const named = line[g] as Record<string, number> | undefined;
          expect(named === undefined).toBe(xs.length === 0);
          SEASON_LINE_COLUMNS[g].forEach((c, k) => named !== undefined && expect(named[c] ?? 0, `${p} ${g}.${c}`).toBe(xs[k]));
        });
      }
    }
    expect(one.state).toBe(held);
    expect(JSON.stringify(one.ask({ op: "save" }, "saved").save)).toBe(before);
    return { ui: one, leaders };
  }
  const full = (l: { lists: readonly { rows: readonly unknown[] }[] }): boolean => l.lists.every((x) => x.rows.length === 5);

  it("before week 1: kept, the whole season, nobody listed", () => {
    const { leaders } = read(drafted);
    expect(leaders).toMatchObject({ from: null, kept: true });
    expect(leaders.lists.every((l) => l.rows.length === 0 && l.moreTied === 0)).toBe(true);
  });

  it("mid-season, in the playoffs and when complete", () => {
    for (const s of [midSeason, regular, ui.state]) {
      const { leaders } = read(s);
      expect(leaders).toMatchObject({ from: null, kept: true });
      expect(full(leaders)).toBe(true);
    }
    expect(ui.state.phase).toBe("complete");
    expect(leagueLeaders(ui.state)).toEqual(leagueLeaders(regular));
  });

  it("an older franchise: from its open week, the same before and after its next game", () => {
    const { ui: one, leaders } = read(beforeStats(midSeason));
    expect(leaders).toMatchObject({ from: 5, kept: true });
    expect(leaders.lists.every((l) => l.rows.length === 0)).toBe(true);
    one.ask({ op: "simWeek", includeUser: true }, "sim");
    const after = read(one.state).leaders;
    expect(after).toMatchObject({ from: 5, kept: true });
    expect(full(after)).toBe(true);
  });

  it("an older franchise in its playoffs or complete: no stats this season", () => {
    for (const s of [regular, ui.state]) {
      const { leaders } = read(beforeStats(s));
      expect(leaders).toMatchObject({ from: null, kept: false });
      expect(leaders.lists.every((l) => l.rows.length === 0)).toBe(true);
    }
  });

  it("an older franchise partway through its last week: no stats this season", () => {
    const results = regular.season.results.slice(0, -3);
    const final = new Set(results.map((r) => r.gameId));
    const s = { ...beforeStats(regular), phase: "regularSeason" as const, season: { ...regular.season, results, playoffs: { games: [], results: [] } }, injuries: (regular.injuries ?? []).filter((i) => final.has(i.gameId)), training: { ...(regular.training as TrainingState), lines: (regular.training?.lines ?? []).filter((l) => final.has(l.gameId)) } };
    expect(read(s).leaders).toMatchObject({ from: WEEKS + 1, kept: false });
  });

  it("an unknown team, no franchise, and malformed requests", () => {
    const { ui: one } = read(drafted);
    expect(one.ask({ op: "teamStats", teamId: "T99" }, "error").error).toEqual({ code: "unknownTeam", teamId: "T99" });
    expect(new Ui().ask({ op: "leaders" }, "error").error).toEqual({ code: "noFranchise" });
    expect(isToWorker({ t: "franchise", req: { op: "teamStats" } })).toBe(false);
    expect(isToWorker({ t: "franchise", req: { op: "teamStats", teamId: 4 } })).toBe(false);
  });
});
