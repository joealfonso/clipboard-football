// Spec checks for M4 franchise screens, slice 3 (docs/specs/m4-franchise-screens.md revision 2): F7
// hub, F7m Franchise menu, F8 league (standings, schedule, bracket, teams), F11 week results, F12
// champion, the caps (FR1), FR14 in the app, C2 (a sim error keeps finished games final), and the
// DESIGN.md franchise rules on these screens (one gold mark, sticky legends, pointer alone). F13 is
// not built yet. Written from the spec, beside season-screens.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, SeasonResult } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import * as SE from "../src/ui/season";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 900_000, hookTimeout: 900_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

installFakeDom();

type Top = { id: string } & Record<string, unknown>;
type Season = { view: SeasonView; standings: unknown; bracket: unknown; week: { results: Map<string, SeasonResult> } | null };

/**
 * The App with a real FranchiseSession behind its client. `intercept` may answer a request itself
 * (returning a reply) instead of the worker, to stand in for a failure.
 */
function seasonApp(o: { intercept?: (req: FranchiseRequest, n: number) => FranchiseReply | null } = {}) {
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
    pressed: null,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  let n = 0;
  const pump = (): void => {
    for (let k = 0; queue.length > 0 && k < 100_000; k++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      const fake = o.intercept?.(q.req, n++) ?? null;
      if (fake !== null) hh.call("onWorker", { t: "franchise", ...(q.id === undefined ? {} : { id: q.id }), res: fake });
      else fs.handle(structuredClone(q.req), q.id);
    }
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const fr = (): Record<string, unknown> & { record: { save: FranchiseState }; season: Season } => (hh.app as unknown as { fr: Record<string, unknown> & { record: { save: FranchiseState }; season: Season } }).fr;
  const reqs = (op: string): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req).filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  /** A click on the button for `k` in the frame (the pointer path picks its data-key). */
  const click = (k: string): void => {
    const b = frame().querySelectorAll("button").find((x) => x.getAttribute("data-key") === k && !x.classes.includes("off"));
    if (b === undefined) throw new Error(`no button ${k} on ${top().id}`);
    hh.call("pick", k);
    pump();
  };
  return { hh, app: hh.app, pump, key, top, fr, reqs, model, frame, click, sent, fs };
}
type A = ReturnType<typeof seasonApp>;

/** A new franchise for seed 2026, slot 6, auto-drafted to the recap. */
function toRecap(a: A): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top().id).toBe("draftRecap");
}

function toHub(a: A): void {
  toRecap(a);
  a.key("1");
  // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
  expect(a.top().id).toBe("pickGuy");
  a.key("Escape");
  expect(a.top().id).toBe("hub");
}

/** Gold marks on screen: menu rows' highlight and selected table lines, outside inert subtrees. */
function goldMarks(root: FakeEl): FakeEl[] {
  const out: FakeEl[] = [];
  const walk = (e: FakeEl, inert: boolean): void => {
    const now = inert || e.attrs.has("inert") || e.inert;
    if (!now && ((e.tagName === "button" && e.classes.includes("row") && e.classes.includes("hl")) || (e.tagName === "tr" && e.classes.includes("sel")) || (e.classes.includes("br-game") && e.classes.includes("sel")))) out.push(e);
    for (const c of e.elements) walk(c, now);
  };
  walk(root, false);
  return out;
}

const digest = (r: SeasonResult): string => JSON.stringify({ id: r.gameId, score: r.score, ot: r.overtime });

// ---------------------------------------------------------------- F7 and F7m

describe("F7 hub and F7m Franchise menu", () => {
  it("Sim's note says your game is simmed too; row 5 Trades (slice 4) is open until after the deadline week; the header has record, division place and week", () => {
    const a = seasonApp();
    toHub(a);
    const rows = a.model().rows;
    expect(rows.find((r) => r.action === "hubSim")?.note).toBe("your game is simmed too");
    // Spec F7 (revision 2): "[5] Trades    Open until after week 9" and "5 Trades: while open, the note
    // reads "Open until after week 9" (`SeasonView.afterWeek`, W1)". "Choices: 6." Build order: slice 4
    // adds "F10 trade, the hub's Trades row" (slice 3's hub had five choices and no Trades row). Row 6 is docs/specs/m5-your-guy-design.md's, Screens 2.
    expect(rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Play this game", "2 Sim this week", "3 Roster", "4 League", "5 Trades", "6 Pick your guy", "Esc Franchise menu"]);
    expect(rows[4]).toMatchObject({ on: true, note: `Open until after week ${data.tradeAi.tradeDeadline.afterWeek}` });
    const head = a.frame().querySelector(".hub-head")?.textContent ?? "";
    expect(head).toMatch(/0-0/);
    expect(head).toMatch(/\d(st|nd|rd|th) in the .+ Conference .+/);
    expect(head).toContain("Week 1 of 18");
  });

  it("load warnings: Continue lands on the hub with the one status line", () => {
    const a = seasonApp();
    toHub(a);
    const record = a.fr().record;
    const stored = a.fr()["stored"];
    const b = seasonApp();
    // The worker's opened reply for this save, with a warning, as a save from another build gets.
    const fsHandle = b.fs.handle.bind(b.fs);
    b.fs.handle = ((req: FranchiseRequest, id?: number) => {
      if (req.op !== "load") return fsHandle(req, id);
      fsHandle(req, -1);
      b.hh.call("onWorker", { t: "franchise", ...(id === undefined ? {} : { id }), res: { op: "opened", seed: 2026, userTeam: (record.save.settings as { userTeam: string }).userTeam, phase: "regularSeason", userGame: "none", warnings: [{ code: "rulesChanged" }] } });
    }) as typeof b.fs.handle;
    Object.assign(b.fr(), { record, stored });
    b.key("3");
    b.key("1");
    expect(b.top().id).toBe("hub");
    expect(b.hh.call<string>("seasonNote")).toBe("This franchise was saved by another version. Some checks were skipped.");
  });

  it("F7m from the recap, the hub and week results: Settings, Controls, Save and exit ('saved after every change'), Back up, Back; the seed line; Esc returns where it came from", () => {
    const a = seasonApp();
    toRecap(a);
    a.key("Escape");
    expect(a.top().id).toBe("franchiseMenu");
    expect(a.model().rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Settings", "2 Controls", "3 Save and exit to main menu", "4 Back up to a file", "Esc Back"]);
    expect(a.model().rows[2]?.note).toBe("saved after every change");
    expect(a.frame().textContent).toContain("Seed 2026");
    expect(a.frame().textContent).not.toMatch(/league seed/i);
    a.key("Escape");
    expect(a.top().id).toBe("draftRecap");
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    a.key("2");
    expect(a.top().id).toBe("weekResults");
    a.key("Escape");
    expect(a.top().id).toBe("franchiseMenu");
    a.key("Escape");
    expect(a.top().id).toBe("weekResults");
  });
});

// ---------------------------------------------------------------- F11, FR14, C2

describe("F11 week results", () => {
  it("FR14 in the app: the week the app simmed game by game equals one simWeek { includeUser: true } on the same save, by digest", () => {
    const a = seasonApp();
    toHub(a);
    const before = structuredClone(a.fr().record.save);
    a.key("2");
    expect(a.top().id).toBe("weekResults");
    const mine = [...(a.fr().season.week?.results.values() ?? [])].map(digest).sort();
    let last: FromWorker | null = null;
    const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
    fs.handle({ op: "load", save: before });
    fs.handle({ op: "simWeek", includeUser: true });
    const res = (last as FromWorker | null) as Extract<FromWorker, { t: "franchise" }> | null;
    if (res === null || res.res.op !== "sim") throw new Error("simWeek");
    expect(mine).toEqual(res.res.played.map(digest).sort());
    expect(mine.length).toBeGreaterThan(0);
  });

  it("C2: a game that errors leaves the finished games final and saved; its line reads 'Couldn't finish'; the hub shows the week partly played", () => {
    let sims = 0;
    let failedId = "";
    const a = seasonApp({
      intercept: (req) => {
        if (req.op !== "simGame") return null;
        sims++;
        if (sims !== 3) return null;
        failedId = req.gameId;
        return { op: "sim", played: [], stopped: true, failed: { gameId: req.gameId, message: "boom" }, view: a.fr().season.view };
      },
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    toHub(a);
    a.key("2");
    err.mockRestore();
    expect(a.top().id).toBe("weekResults");
    const w = a.fr().season.week;
    expect(w?.results.size).toBe(2);
    expect(a.app["status"]).toBe("A game couldn't be simmed. The finished games are saved.");
    expect(a.frame().textContent).toContain("Couldn't finish");
    // The two finished games are in the stored record.
    expect(a.fr().record.save.season.results.map((r) => r.gameId).sort()).toEqual([...(w?.results.keys() ?? [])].sort());
    expect(failedId).not.toBe("");
    // Continue goes to the hub, which offers the rest of the week; your game (first) is final.
    expect(a.model().rows[0]?.on).toBe(true);
    a.key(" ");
    expect(a.top().id).toBe("hub");
    const sim = a.model().rows.find((r) => r.action === "hubSim");
    expect(sim?.label).toBe("Sim the rest of the week");
    expect(a.model().rows[0]).toMatchObject({ on: false, reason: "your game is final" });
    expect(a.frame().textContent).toMatch(/Your game: .+\d+, .+\d+\./);
    // Sim the rest of the week finishes it without re-simming the finished games.
    const before = a.reqs("simGame").length;
    a.key("2");
    const again = a.reqs("simGame").slice(before).map((r) => (r as { gameId: string }).gameId);
    for (const id of w?.results.keys() ?? []) expect(again).not.toContain(id);
    expect(again).toContain(failedId);
  });

  it("2 Standings opens League on Standings, and Esc there returns to week results", () => {
    const a = seasonApp();
    toHub(a);
    a.key("2");
    const row = a.model().rows.find((r) => r.label === "Standings");
    expect(row?.key).toBe("2");
    a.key("2");
    expect(a.top().id).toBe("league");
    expect(a.top()["tab"]).toBe(0);
    a.key("Escape");
    expect(a.top().id).toBe("weekResults");
  });
});

// ---------------------------------------------------------------- F8

describe("F8 league", () => {
  it("Standings before week 1: 'No games played yet.'; Division view: eight groups, your division first, the spec's columns, the You tag", () => {
    const a = seasonApp();
    toHub(a);
    a.key("4");
    expect(a.top().id).toBe("league");
    expect(a.hh.call<string>("seasonNote")).toBe("No games played yet.");
    const f = a.frame();
    const heads = f.querySelectorAll("th").map((x) => x.textContent.trim());
    for (const c of ["W", "L", "T", "Pct", "PF", "PA", "Div", "Conf", "Strk"]) expect(heads, c).toContain(c);
    const groups = f.querySelectorAll("tr").filter((tr) => tr.classes.includes("group"));
    expect(groups).toHaveLength(8);
    const place = SE.divisionPlaceText(a.fr().season.standings as never, (a.fr().record.save.settings as { userTeam: string }).userTeam, a.fr()["league"] as never);
    expect(place).toContain(groups[0]?.textContent.trim() ?? "-");
    expect(f.textContent).toContain("You");
    expect(f.textContent).not.toMatch(/games? back|\bGB\b|Clinched/i);
  });

  it("Playoff picture: outside teams show W-L-T and Pct; Schedule My team: the highlight opens on the current week, results read 'W 24-17'; the box score has no Players or Game log tab", () => {
    const a = seasonApp();
    toHub(a);
    a.key("2");
    a.key(" ");
    a.key("4");
    a.key("v");
    a.key("v");
    const pic = a.frame().textContent;
    expect(pic).toContain("Playoff line");
    // The teams outside the line: their W-L-T (all three) and Pct cells.
    const cells = a.frame().querySelectorAll("td").map((c) => c.textContent.trim());
    expect(cells.some((c) => /^\d+-\d+-\d+$/.test(c))).toBe(true);
    expect(cells.some((c) => /^(\.\d{3}|1\.000)$/.test(c))).toBe(true);
    const heads = a.frame().querySelectorAll("th").map((x) => x.textContent.trim());
    expect(heads).toEqual(expect.arrayContaining(["W-L-T", "Pct"]));
    a.key("2");
    expect(a.top()["tab"]).toBe(1);
    const lines = SE.myScheduleLines(a.fr().season.view, (a.fr().record.save.settings as { userTeam: string }).userTeam);
    const sel = a.top()["sel"] as number;
    expect(lines[sel]?.week).toBe(a.fr().season.view.openWeek);
    const results = a.frame().querySelectorAll("td").map((c) => c.textContent.trim()).filter((c) => /^[WLT] \d+-\d+$/.test(c));
    expect(results.length).toBeGreaterThanOrEqual(1);
    // Week 1's line: open its box score.
    a.key("Home");
    const first = lines[0];
    if (first !== undefined && (first as { result?: unknown }).result !== null) {
      a.key("Enter");
      expect(a.top().id).toBe("fBox");
      const t = a.frame().textContent;
      expect(t).not.toMatch(/\bPlayers\b|Game log/);
    }
  });

  it("FR24 on screen: before the playoffs the bracket reads 'If the season ended today' and every undecided slot 'To be decided', with no scores", () => {
    const a = seasonApp();
    toHub(a);
    a.key("4");
    a.key("3");
    const t = a.frame().textContent;
    expect(t).toContain("If the season ended today");
    const b = a.fr().season.bracket as { rounds: { games: { home: string | null; away: string | null }[] }[] };
    const empty = b.rounds.flatMap((r) => r.games).reduce((n, g) => n + (g.home === null ? 1 : 0) + (g.away === null ? 1 : 0), 0);
    expect(empty).toBeGreaterThan(0);
    expect(t.split("To be decided").length - 1).toBe(empty);
    // Conference and title names come from the worker, never literals (FR15).
    for (const c of data.league.conferences) expect(t).toContain(c.name);
  });
});

// ---------------------------------------------------------------- a whole season: bye, playoffs, F12

describe("a season by the hub: bye week, playoffs, champion, season complete and browsable", () => {
  it("the bye week's hub; League opens on Bracket in the playoffs; round names on the hub and F11; F12 then Roster and League stay", () => {
    const a = seasonApp();
    toHub(a);
    let sawBye = false;
    let sawPlayoffs = false;
    for (let n = 0; n < 40 && a.top().id === "hub"; n++) {
      const v = a.fr().season.view;
      const rows = a.model().rows;
      if (rows[0]?.reason === "no game this week" && !sawBye) {
        sawBye = true;
        expect(a.frame().textContent).toContain("Bye week.");
        expect(a.frame().querySelector(".hub-band")).toBeNull();
        expect(rows[1]?.label).toBe("Sim the week");
      }
      if (v.phase === "playoffs" && !sawPlayoffs) {
        sawPlayoffs = true;
        const round = SE.roundName(a.fr().season.bracket as never, v.openRound);
        expect(round).not.toBeNull();
        expect(a.frame().querySelector(".hub-head")?.textContent).toContain(round as string);
        a.key("4");
        expect(a.top().id).toBe("league");
        expect(a.top()["tab"]).toBe(2);
        a.key("Escape");
        const sim = a.model().rows.find((r) => r.action === "hubSim");
        if (sim?.on === true) {
          a.key("2");
          expect(a.frame().textContent).toContain(round as string);
          a.key(" ");
          continue;
        }
      }
      const sim = rows.find((r) => r.action === "hubSim");
      if (sim === undefined || !sim.on) break;
      a.key("2");
      a.key(" ");
    }
    expect(sawBye).toBe(true);
    expect(sawPlayoffs).toBe(true);
    expect(a.top().id).toBe("champion");
    // A1: one gold mark on the champion screen.
    expect(goldMarks(a.frame())).toHaveLength(1);
    a.key("1");
    expect(a.top().id).toBe("hub");
    const rows = a.model().rows;
    expect(rows.find((r) => r.action === "hubPlay")?.on).toBe(false);
    expect(rows.find((r) => r.action === "hubSim")?.on).toBe(false);
    const roster = rows.find((r) => r.label === "Roster");
    const league = rows.find((r) => r.label === "League");
    expect(roster?.on).toBe(true);
    expect(league?.on).toBe(true);
    a.key(roster?.key ?? "3");
    expect(a.top().id).toBe("fRoster");
    a.key("Escape");
    a.key(league?.key ?? "4");
    expect(a.top().id).toBe("league");
    expect(a.frame().textContent).not.toContain("To be decided");
  });
});

// ---------------------------------------------------------------- caps, A1, legends, pointer

describe("FR1, A1, sticky legends and the pointer alone on the season screens", () => {
  it("FR1: the Franchise menu has 5 choices and no decision; week results' rows include Continue, Standings and Esc; the champion has Continue and Bracket", () => {
    const fm = S.franchiseMenuScreen({ seed: 2026 });
    expect(fm.rows).toHaveLength(5);
    expect(fm.rows.filter((r) => r.action === "hubPlay" || r.action === "hubSim")).toHaveLength(0);
    const wr = S.weekResultsScreen({ running: false, canOpen: true });
    expect(wr.rows.length).toBeLessThanOrEqual(7);
    expect(wr.rows.map((r) => r.label)).toEqual(expect.arrayContaining(["Continue", "Standings"]));
    expect(wr.rows.map((r) => r.key)).toEqual(expect.arrayContaining(["Esc"]));
    expect(S.championScreen().rows.map((r) => r.label)).toEqual(["Continue", "Bracket"]);
    for (const tab of S.LEAGUE_TABS) expect(S.leagueScreen({ tab, view: "x", open: { label: "Roster" }, byWeek: true }).rows.length, tab).toBeLessThanOrEqual(5);
  });

  it("A1: one gold mark on the hub, each League tab and week results; League and week results use the sticky key legend, not menu rows", () => {
    const a = seasonApp();
    toHub(a);
    expect(goldMarks(a.frame()), "hub").toHaveLength(1);
    a.key("2");
    expect(goldMarks(a.frame()), "week results").toHaveLength(1);
    expect(a.frame().querySelectorAll(".rows"), "week results rows").toHaveLength(0);
    expect(a.frame().querySelector(".key-legend"), "week results legend").not.toBeNull();
    a.key(" ");
    a.key("4");
    for (const t of ["1", "2", "3", "4"]) {
      a.key(t);
      const f = a.frame();
      expect(goldMarks(f), `league tab ${t}`).toHaveLength(1);
      expect(f.querySelectorAll(".rows"), `league tab ${t} rows`).toHaveLength(0);
      expect(f.querySelector(".key-legend"), `league tab ${t} legend`).not.toBeNull();
      expect(f.classes).not.toContain("draft-room");
    }
    const sticky = /\.menu-frame:not\(\.draft-room\) \.key-legend\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? "";
    expect(sticky).toMatch(/position:\s*sticky/);
    expect(sticky).toMatch(/bottom:\s*0/);
  });

  it("the pointer alone: hub Sim, Continue, League, a tab, Close back to the hub", () => {
    const a = seasonApp();
    toHub(a);
    const onKey = vi.fn();
    a.app["onKey"] = onKey;
    a.click("2");
    expect(a.top().id).toBe("weekResults");
    a.click(a.model().rows.find((r) => r.label === "Continue")?.key ?? "Space");
    expect(a.top().id).toBe("hub");
    a.click("4");
    expect(a.top().id).toBe("league");
    const tabs = a.frame().querySelectorAll(".tabs .tab");
    tabs[1]?.fire("click");
    a.pump();
    expect(a.top()["tab"]).toBe(1);
    expect(onKey).not.toHaveBeenCalled();
    // docs/specs/m2-close-and-back.md: Close, not an Esc key in the legend. It runs Esc's own action, so the App's keys are back for it.
    Reflect.deleteProperty(a.app, "onKey");
    a.frame().querySelector(".close-btn")?.fire("click", { detail: 0 });
    a.pump();
    expect(a.top().id).toBe("hub");
  });
});
