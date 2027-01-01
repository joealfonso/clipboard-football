// The season's screens, slice 3 (docs/specs/m4-franchise-screens.md F7 hub, F7m, F8 league, F11
// week results, F12 champion): the pure words and orders in season.ts, the screen models' caps, and
// the App driven from the draft's end through a whole simmed season against a real FranchiseSession
// (the worker's side, in Node).

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Bracket, FranchiseState, SeasonResult, Standings } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import * as SE from "../src/ui/season";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();

/** A worker session answered in Node, for the pure checks. */
function session(): { ask: (req: FranchiseRequest) => FranchiseReply; fs: FranchiseSession } {
  let last: FromWorker | null = null;
  const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
  return {
    fs,
    ask: (req) => {
      fs.handle(req);
      const m = last as FromWorker | null;
      if (m === null || m.t !== "franchise") throw new Error(`${req.op}: no reply`);
      return m.res;
    },
  };
}

const viewOf = (r: FranchiseReply): SeasonView => {
  if (r.op === "season" || r.op === "sim") return r.view;
  throw new Error(`expected a season view, got ${r.op}`);
};

/** A franchise auto-drafted for seed 2026, the user the sixth team (the #1 seed in this league after the season). */
function drafted(): { ask: (req: FranchiseRequest) => FranchiseReply; user: string; fs: FranchiseSession } {
  const w = session();
  const teams = w.ask({ op: "teams", seed: 2026 });
  if (teams.op !== "teams") throw new Error("teams");
  const user = (teams.teams[5] as { id: string }).id;
  w.ask({ op: "create", seed: 2026, userTeam: user, draftSlot: 6, standouts: false, closeCalls: false });
  w.ask({ op: "setAutoDraft", on: true });
  w.ask({ op: "runDraft", through: "end" });
  return { ...w, user };
}

describe("season.ts: the hub's state, the week's games and the standings words", () => {
  let start: SeasonView;
  let user: string;
  let playoffs: SeasonView;
  let bracket: Bracket;
  let standings: Standings;
  beforeAll(() => {
    const w = drafted();
    user = w.user;
    start = viewOf(w.ask({ op: "seasonView" }));
    playoffs = viewOf(w.ask({ op: "simTo", week: start.weeks + 1 }));
    const b = w.ask({ op: "bracket" });
    const st = w.ask({ op: "standings" });
    if (b.op !== "bracket" || st.op !== "standings") throw new Error("bracket");
    bracket = b.bracket;
    standings = st.standings;
  });

  it("week 1: the open week's games in schedule order, the user's first in F11's order; the hub reads 'game'", () => {
    const games = SE.weekGames(start);
    expect(games.map((g) => g.id)).toEqual(start.schedule.filter((g) => g.week === 1).map((g) => g.id));
    const ordered = SE.userFirst(games, user);
    expect(ordered[0]?.home === user || ordered[0]?.away === user).toBe(true);
    expect(new Set(ordered.map((g) => g.id))).toEqual(new Set(games.map((g) => g.id)));
    expect(SE.hubState(start, user).kind).toBe("game");
    expect(SE.weekText(start, null)).toBe(`Week 1 of ${start.weeks}`);
  });

  it("a bye week reads 'bye'; a week with the user's game final reads 'ownFinal'", () => {
    const byeWeek = Array.from({ length: start.weeks }, (_, i) => i + 1).find((w) => !start.schedule.some((g) => g.week === w && (g.home === user || g.away === user))) as number;
    expect(SE.hubState({ ...start, openWeek: byeWeek }, user).kind).toBe("bye");
    const mine = start.schedule.find((g) => g.week === 1 && (g.home === user || g.away === user)) as { id: string; home: string; away: string };
    const fake = { gameId: mine.id, week: 1, home: mine.home, away: mine.away, score: { home: 24, away: 17 }, touchdowns: { home: 3, away: 2 } } as unknown as SeasonResult;
    const st = SE.hubState({ ...start, results: [fake] }, user);
    expect(st.kind).toBe("ownFinal");
    expect(SE.scoreLine(fake, (id) => id)).toBe(`${mine.home} 24, ${mine.away} 17`);
  });

  it("playoffs: a first-round bye for the user's seed, else out; the week reads the round's name", () => {
    const byes = bracket.rounds[0]?.byes.map((b) => b.teamId) ?? [];
    expect(playoffs.phase).toBe("playoffs");
    expect(SE.weekText(playoffs, bracket)).toBe(bracket.rounds[0]?.name);
    if (byes.includes(user)) expect(SE.hubState(playoffs, user, byes).kind).toBe("firstRoundBye");
    const outTeam = standings.teams.find((t) => SE.seedOf(standings, t.teamId) === null)?.teamId as string;
    expect(SE.hubState(playoffs, outTeam, byes).kind).toBe("out");
    expect(SE.seasonOverLine(standings, outTeam, null)).toMatch(/^Your season is over\. \d+-\d+(-\d+)?, \d+(st|nd|rd|th) in the /);
  });

  it("standings words: Pct like '.750', streaks like 'W4', the playoff picture's seeds and what each holds", () => {
    expect(SE.pctText(0.75)).toBe(".750");
    expect(SE.pctText(1)).toBe("1.000");
    expect(SE.pctText(0)).toBe(".000");
    expect(SE.streakText({ kind: "W", length: 4 })).toBe("W4");
    expect(SE.streakText(null)).toBe("");
    const byes = SE.byeCount(bracket);
    expect(byes).toBe(1);
    const parts = SE.playoffPicture(standings, null, byes);
    for (const p of parts) {
      expect(p.seeds.map((s) => s.place)).toEqual(p.seeds.map((_, i) => i + 1));
      expect(p.seeds[0]?.holds).toBe("1st seed, first-round bye");
      expect(p.seeds[1]?.holds).toBe("2nd seed");
      expect(p.seeds.length + p.outside.length).toBe(16);
    }
    const div = SE.divisionGroups(standings, user, null);
    expect(div).toHaveLength(8);
    expect(div[0]?.lines.some((l) => l.teamId === user)).toBe(true);
    expect(SE.conferenceGroups(standings, null).map((g) => g.lines.length)).toEqual([16, 16]);
  });

  it("schedule: one My team line per week, byes are the weeks with no game; By week lists the week's games", () => {
    const lines = SE.myScheduleLines(playoffs, user);
    expect(lines).toHaveLength(playoffs.weeks);
    const games = playoffs.schedule.filter((g) => g.home === user || g.away === user).length;
    expect(lines.filter((l) => l.result === "Bye")).toHaveLength(playoffs.weeks - games);
    for (const l of lines.filter((x) => x.played)) expect(l.result).toMatch(/^[WLT] \d+-\d+$/);
    expect(SE.weekScheduleLines(playoffs, 3).map((l) => l.game.id)).toEqual(playoffs.schedule.filter((g) => g.week === 3).map((g) => g.id));
  });

  it("FR24: the bracket's undecided slots are null (drawn 'To be decided'), and only decided games carry a connector", () => {
    const cols = SE.bracketColumns(bracket, { rounds: 53, conferences: data.league.conferences, units: data.roster.units, maxPerSide: 3 });
    const games = SE.bracketGames(cols);
    expect(games).toHaveLength(bracket.rounds.reduce((a, r) => a + r.games.length, 0));
    const later = games.filter((g) => g.round > 1);
    expect(later.length).toBeGreaterThan(0);
    for (const g of later) {
      expect(g.top).toBeNull();
      expect(g.bottom).toBeNull();
      expect(g.decided).toBe(false);
    }
    for (const g of games.filter((x) => x.round === 1)) expect(g.decided).toBe(true);
    // Left to right: the first conference's rounds, the title game, the second's in reverse.
    expect(cols.map((c) => c.round)).toEqual([1, 2, 3, 4, 3, 2, 1]);
    expect(SE.titleGameName(bracket)).toBe(bracket.rounds.at(-1)?.name);
    // Arrows: down within a column, right to the next column.
    expect(SE.bracketMove(cols, 0, "down")).toBe(1);
    expect(SE.bracketMove(cols, 0, "right")).toBe(3);
  });

  it("F11 words: the progress header, a game's status", () => {
    expect(SE.progressText(9, 16)).toBe("Simulating: 9 of 16 games");
    expect(SE.progressText(16, 16)).toBe("All 16 games are final.");
    expect(SE.gameStatus({ overtime: false }, { running: false, failed: false })).toBe("Final");
    expect(SE.gameStatus({ overtime: true }, { running: false, failed: false })).toBe("Final, OT");
    expect(SE.gameStatus(undefined, { running: true, failed: false })).toBe("Simulating...");
    expect(SE.gameStatus(undefined, { running: false, failed: true })).toBe("Couldn't finish");
    expect(SE.weekResultsTitle({ week: 5, round: null })).toBe("Week 5 results");
  });
});

describe("FR14: per-game simGame gives the results of one simWeek { includeUser: true }", () => {
  it("in the regular season and in a playoff round, by digest", () => {
    for (const toPlayoffs of [false, true]) {
      const a = drafted();
      const b = drafted();
      if (toPlayoffs) {
        const weeks = viewOf(a.ask({ op: "seasonView" })).weeks;
        a.ask({ op: "simTo", week: weeks + 1 });
        b.ask({ op: "simTo", week: weeks + 1 });
      }
      const v = viewOf(a.ask({ op: "seasonView" }));
      const one: SeasonResult[] = [];
      for (const g of SE.userFirst(SE.weekGames(v), a.user)) {
        const r = a.ask({ op: "simGame", gameId: g.id });
        if (r.op !== "sim") throw new Error(JSON.stringify(r));
        one.push(...r.played);
      }
      const all = b.ask({ op: "simWeek", includeUser: true });
      if (all.op !== "sim") throw new Error(JSON.stringify(all));
      const digests = (rs: readonly SeasonResult[]): string[] => rs.map((r) => `${r.gameId}:${r.digest}`).sort();
      expect(digests(one)).toEqual(digests(all.played));
      expect(one.length).toBeGreaterThan(0);
    }
  });
});

describe("screen models: the caps (FR1) for slice 3", () => {
  it("hub in every state, the Franchise menu, League on every tab, week results, the champion, the recap", () => {
    const models: S.ScreenModel[] = [
      ...(["loading", "game", "bye", "ownFinal", "inProgress", "out", "firstRoundBye", "complete"] as const).flatMap((state) => [S.hubScreen({ state, playoffs: false }), S.hubScreen({ state, playoffs: true, resumeNote: "Comets 7, Herons 10, 2nd 14:53" })]),
      S.franchiseMenuScreen({ seed: 2026 }),
      ...S.LEAGUE_TABS.flatMap((tab) => [S.leagueScreen({ tab, view: "x", open: { label: "Roster" }, byWeek: false }), S.leagueScreen({ tab, view: "x", open: { label: "Box score", reason: "not played yet" }, byWeek: true })]),
      S.weekResultsScreen({ running: true, canOpen: false }),
      S.weekResultsScreen({ running: false, canOpen: true }),
      S.championScreen(),
      S.franchiseBoxScreen(),
      S.draftRecapScreen(),
    ];
    const saves = new Set(["hubPlay", "hubSim"]);
    for (const m of models) {
      expect(m.rows.length, m.id).toBeLessThanOrEqual(7);
      expect(new Set(m.rows.map((r) => r.key)).size, m.id).toBe(m.rows.length);
      expect(m.rows.filter((r) => saves.has(r.action)).length, m.id).toBeLessThanOrEqual(5);
    }
    expect(S.hubScreen({ state: "game", playoffs: false }).rows.map((r) => r.label)).toEqual(["Play this game", "Sim this week", "Roster", "League", "Franchise menu"]);
    expect(S.hubScreen({ state: "ownFinal", playoffs: false }).rows[1]?.label).toBe("Sim the rest of the week");
    expect(S.hubScreen({ state: "bye", playoffs: false }).rows[0]?.reason).toBe("no game this week");
    expect(S.hubScreen({ state: "inProgress", playoffs: false }).rows[1]).toMatchObject({ on: true, label: "Sim the rest of the week", note: "your game goes on from where you stopped" });
    expect(S.hubScreen({ state: "inProgress", playoffs: true }).rows[1]?.label).toBe("Sim the rest of the round");
    expect(S.hubScreen({ state: "out", playoffs: true }).rows[1]?.label).toBe("Sim the round");
    expect(S.hubScreen({ state: "complete", playoffs: false }).rows.slice(0, 2).every((r) => !r.on && r.reason === "the season is complete")).toBe(true);
    // Slice 3 has no Trades row.
    for (const m of models) expect(m.rows.some((r) => /trade/i.test(r.label))).toBe(false);
  });
});

// ---------------------------------------------------------------- the App, through a season

type Top = { id: string } & Record<string, unknown>;

function seasonApp() {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: ToWorker[] = [];
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: ToWorker) => {
        sent.push(m);
        if (m.t === "franchise") queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
      },
    },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 100_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const ev = (k: string): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  const key = (k: string): void => {
    hh.call("onKey", ev(k));
    pump();
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const fr = (): Record<string, unknown> & { record: { save: FranchiseState } } => (hh.app as unknown as { fr: Record<string, unknown> & { record: { save: FranchiseState } } }).fr;
  const reqs = (op: string): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req).filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const frameText = (): string => hh.call<FakeEl>("menuFrame").textContent;
  return { hh, app: hh.app, pump, key, top, fr, reqs, model, frameText, sent, fs };
}

/** From the main menu: a new franchise for seed 2026, auto-drafted to the recap. */
function toRecap(a: ReturnType<typeof seasonApp>): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  expect(a.top().id).toBe("draft");
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top().id).toBe("draftRecap");
}

describe("the App: recap, hub, week results, league, champion", () => {
  it("F6 -> F7: Start the season opens the hub; Esc opens the Franchise menu; Save and exit saves and leaves", () => {
    const a = seasonApp();
    toRecap(a);
    expect(a.model().rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Start the season", "2 Roster", "3 League", "Esc Franchise menu"]);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    expect(a.reqs("seasonView").length).toBeGreaterThan(0);
    const rows = a.model().rows;
    // Slice 4: the Trades row, open until the deadline (W1).
    expect(rows.map((r) => r.label)).toEqual(["Play this game", "Sim this week", "Roster", "League", "Trades", "Pick your guy", "Franchise menu"]);
    expect(rows[4]?.note).toBe(`Open until after week ${(a.fr()["season"] as { view: SeasonView }).view.afterWeek}`);
    expect(rows[1]?.on).toBe(true);
    // F13 built: Play this game is on in week 1, and the hub opens on its first row that is on.
    expect(rows[0]?.on).toBe(true);
    expect(a.hh.app["highlight"]).toBe(rows.findIndex((r) => r.on));
    expect(a.hh.app["highlight"]).toBe(0);
    const text = a.frameText();
    expect(text).toMatch(/Week 1 of 18/);
    expect(text).toMatch(/If the season ended today: /);
    a.key("Escape");
    expect(a.top().id).toBe("franchiseMenu");
    expect(a.model().rows.map((r) => r.label)).toEqual(["Settings", "Controls", "Save and exit to main menu", "Back up to a file", "Back"]);
    expect(a.model().lines).toEqual(["Seed 2026."]);
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    a.key("Escape");
    const saves = a.reqs("save").length;
    a.key("3");
    expect(a.reqs("save").length).toBe(saves + 1);
    expect(a.top().id).toBe("title");
  });

  it("F11: Sim this week sends one simGame per game, your game first, saves after each, Continue off until all are final; then the hub's week moves on", () => {
    const a = seasonApp();
    toRecap(a);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    const season = (): { view: SeasonView } => a.fr()["season"] as { view: SeasonView };
    const v = season().view;
    const user = v.userGame?.gameId;
    const before = a.reqs("simGame").length;
    const savesBefore = a.reqs("save").length;
    a.key("2");
    expect(a.top().id).toBe("weekResults");
    const sims = a.reqs("simGame").slice(before) as Extract<FranchiseRequest, { op: "simGame" }>[];
    const games = SE.weekGames(v);
    expect(sims).toHaveLength(games.length);
    expect(sims[0]?.gameId).toBe(user);
    expect(new Set(sims.map((s) => s.gameId))).toEqual(new Set(games.map((g) => g.id)));
    expect(a.reqs("save").length - savesBefore).toBe(games.length);
    expect(a.model().rows[0]?.on).toBe(true);
    const text = a.frameText();
    expect(text).toContain(`All ${games.length} games are final.`);
    expect(text).toContain("Week 1 results");
    // Enter on the first line (your game) opens its box score: the line score and the Team tab only.
    a.key("Enter");
    expect(a.top().id).toBe("fBox");
    expect(a.frameText()).toMatch(/First downs/);
    a.key("Escape");
    a.key(" ");
    expect(a.top().id).toBe("hub");
    expect(season().view.openWeek).toBe(2);
    expect(a.frameText()).toMatch(/Last week: /);
    // The stored record holds week 1.
    expect(a.fr().record.save.season.results).toHaveLength(games.length);
  });

  it("F11 while games run: Continue is off ('games still running') and nothing reaches the hub early", () => {
    const a = seasonApp();
    toRecap(a);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    // Press Sim without answering the worker: the first simGame is out, the rest wait.
    a.hh.call("onKey", { key: "2", repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    expect(a.top().id).toBe("weekResults");
    const m = a.model();
    expect(m.rows[0]?.on).toBe(false);
    expect(m.rows[0]?.reason).toBe("games still running");
    expect(a.reqs("simGame")).toHaveLength(1);
    a.hh.call("onKey", { key: " ", repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    expect(a.top().id).toBe("weekResults");
    a.pump();
    a.key(" ");
    expect(a.top().id).toBe("hub");
  });

  it("F8: League opens on Standings; 1 to 4 change the tab, V the view; Enter on a team opens its roster; the bracket says 'To be decided'", () => {
    const a = seasonApp();
    toRecap(a);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    a.key("4");
    expect(a.top().id).toBe("league");
    expect(a.top()["tab"]).toBe(0);
    let text = a.frameText();
    expect(text).toContain("View: Division");
    expect(a.model().rows.map((r) => r.label)).toEqual(["Tab", "View", "Roster", "Back"]);
    a.key("v");
    expect(a.frameText()).toContain("View: Conference");
    a.key("v");
    text = a.frameText();
    expect(text).toContain("Playoff line");
    expect(text).toContain("1st seed, first-round bye");
    expect(text).not.toMatch(/games? back|\bGB\b/i);
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    a.key("Escape");
    a.key("2");
    expect(a.frameText()).toContain("View: My team");
    a.key("v");
    expect(a.model().rows.map((r) => r.key)).toContain("Left");
    a.key("ArrowRight");
    expect(a.frameText()).toContain("Week 2 of 18");
    a.key("Enter");
    expect(a.hh.app["status"]).toBe("Not played yet.");
    a.key("3");
    text = a.frameText();
    expect(text).toContain("If the season ended today");
    expect(text).toContain("To be decided");
    a.key("4");
    expect(a.frameText()).toContain("Sort: Team average");
    expect(a.model().rows[1]?.label).toBe("Sort");
    a.key("Escape");
    expect(a.top().id).toBe("hub");
  });

  it("a whole season simmed from the hub reaches the champion (F12), then the hub reads season complete", () => {
    const a = seasonApp();
    toRecap(a);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    for (let n = 0; n < 40 && a.top().id === "hub"; n++) {
      const sim = a.model().rows.find((r) => r.action === "hubSim");
      if (sim === undefined || !sim.on) break;
      a.key("2");
      expect(a.top().id).toBe("weekResults");
      a.key(" ");
    }
    expect(a.top().id).toBe("champion");
    const text = a.frameText();
    const title = data.league.titleGame;
    expect(text.toUpperCase()).toContain(`${title} champions`.toUpperCase());
    expect(a.model().rows.map((r) => r.label)).toEqual(["Continue", "Bracket"]);
    a.key("2");
    expect(a.top().id).toBe("league");
    expect(a.top()["tab"]).toBe(2);
    expect(a.frameText()).not.toContain("To be decided");
    a.key("Escape");
    a.key("1");
    expect(a.top().id).toBe("hub");
    const rows = a.model().rows;
    expect(rows[0]?.reason).toBe("the season is complete");
    expect(rows[1]?.reason).toBe("the season is complete");
    expect(a.frameText()).toContain("More seasons come with a later update.");
    expect(a.fr().record.save.phase).toBe("complete");
  });
});

describe("SEASON_LAYOUT matches styles.css", () => {
  it("the hub's narrow media query is hubNarrowUnder px of content plus the dashboard gutter; bracketTableUnder is read in app.ts only (no media query claims it)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { DASHBOARD, SEASON_LAYOUT } = await import("../src/ui/tokens");
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
    const m = /SEASON_LAYOUT\.hubNarrowUnder[^\n]*\*\/\s*@media \(max-width: (\d+)px\)\s*\{\s*\.hub-table \.wide/.exec(css);
    expect(m, "the hub's narrow media query").not.toBeNull();
    expect(Number(m?.[1])).toBe(SEASON_LAYOUT.hubNarrowUnder + DASHBOARD.gutter - 1);
    expect(css).not.toMatch(/SEASON_LAYOUT\.bracketTableUnder/);
  });
});

describe("F8 Bracket (art-director slice 3): connectors, the champion, one-view tab, the switch to the table", () => {
  let early: Bracket;
  let final: Bracket;
  beforeAll(() => {
    const w = drafted();
    const start = viewOf(w.ask({ op: "seasonView" }));
    w.ask({ op: "simTo", week: start.weeks + 1 });
    const b1 = w.ask({ op: "bracket" });
    if (b1.op !== "bracket") throw new Error("bracket");
    early = b1.bracket;
    for (let n = 0; n < 10; n++) {
      const v = viewOf(w.ask({ op: "seasonView" }));
      if (v.phase === "complete") break;
      w.ask({ op: "simWeek", includeUser: true });
    }
    const b2 = w.ask({ op: "bracket" });
    if (b2.op !== "bracket") throw new Error("bracket");
    final = b2.bracket;
  });

  it("connectors run only to games with both teams known, from the game each team won (or its bye); none at the playoffs' start", () => {
    const league = { rounds: 53, conferences: data.league.conferences, units: data.roster.units, maxPerSide: 3 };
    const earlyCols = SE.bracketColumns(early, league);
    // Round 1 has both teams but nothing feeds it yet except nothing (no earlier round): no links.
    expect(SE.bracketLinks(earlyCols)).toEqual([]);
    const cols = SE.bracketColumns(final, league);
    const links = SE.bracketLinks(cols);
    const games = SE.bracketGames(cols);
    const later = games.filter((g) => g.round > 1);
    // Every later game has exactly two feeders (a game or a bye per team), and every link ends at a decided game.
    for (const g of later) {
      const id = SE.bracketGameId(games.indexOf(g));
      expect(links.filter((l) => l.to === id), id).toHaveLength(2);
    }
    for (const l of links) {
      const to = games[Number(l.to.slice(3))];
      expect(to?.decided).toBe(true);
    }
    // A feeding game's winner plays in the game it links to.
    for (const l of links.filter((x) => !x.from.startsWith("br-bye-"))) {
      const from = games[Number(l.from.slice(3))] as SE.BracketGameText;
      const to = games[Number(l.to.slice(3))] as SE.BracketGameText;
      expect([to.top?.teamId, to.bottom?.teamId]).toContain(from.game.result?.winner);
    }
    expect(final.champion).not.toBeNull();
  });

  it("the highlight stays on the same game across the stage and table orders; the Bracket tab has no V row; the box score's line score is not a dense table", () => {
    const league = { rounds: 53, conferences: data.league.conferences, units: data.roster.units, maxPerSide: 3 };
    const cols = SE.bracketColumns(final, league);
    const stage = SE.bracketGames(cols);
    const table = SE.bracketGames(SE.tableColumns(cols));
    for (let i = 0; i < stage.length; i++) {
      const t = SE.bracketSelAcross(cols, i, false, true);
      expect(table[t]).toBe(stage[i]);
      expect(SE.bracketSelAcross(cols, t, true, false)).toBe(i);
    }
    expect(S.leagueScreen({ tab: "Bracket", view: "Bracket", open: { label: "Box score" }, byWeek: false, viewOff: "the bracket has one view" }).rows.map((r) => r.key)).toEqual(["1", "Enter", "Esc"]);
    expect(S.leagueScreen({ tab: "Standings", view: "Division", open: { label: "Roster" }, byWeek: false }).rows.map((r) => r.key)).toEqual(["1", "V", "Enter", "Esc"]);
  });
});

describe("the franchise box score's line score (hud.lineScore)", () => {
  it("is a line-score table without the dense class", async () => {
    const { boxView } = await import("../src/ui/seasonDom");
    const w = drafted();
    const v = viewOf(w.ask({ op: "seasonView" }));
    const g = v.schedule.find((x) => x.week === 1) as { id: string };
    const r = w.ask({ op: "simGame", gameId: g.id });
    if (r.op !== "sim") throw new Error("sim");
    const [ls, stats] = boxView(r.played[0] as SeasonResult, ["1st", "2nd", "3rd", "4th"], (id) => id) as unknown as FakeEl[];
    expect(ls?.classes).toContain("line-score");
    expect(ls?.classes).not.toContain("dense");
    expect(stats?.classes).toContain("dense");
  });
});
