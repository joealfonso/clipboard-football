// The franchise front door, slice 1 (docs/specs/m4-franchise-screens.md F1 to F4): the words and
// screen models (pure), and the app's flow from the main menu's Franchise row to the draft-room
// route, driven through the App's own handlers with the worker's replies fed in.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseTeam } from "@clipboard-football/shared";
import type { FranchiseReply, FranchiseRequest, LeagueFacts } from "../src/engine/protocol";
import { PLAY_CLOSE_CALLS, PLAY_STANDOUTS } from "../src/engine/playSettings";
import {
  divisionGroups,
  fullFranchiseNote,
  jumpToLetter,
  keepTeam,
  laterSave,
  ordinal,
  readStoredFranchise,
  replaceBody,
  setupLines,
  shortFranchiseNote,
  slotPreview,
  stepSlot,
  teamLine,
  teamSlot,
} from "../src/ui/franchiseMenu";
import * as S from "../src/ui/screens";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const team = (id: string, place: string, nickname: string, conference = "F", division = "North"): FranchiseTeam => ({ id, place, nickname, conference, division });
const LEAGUE: LeagueFacts = { rounds: 53, conferences: [{ id: "F", name: "Founders Conference" }, { id: "P", name: "Pioneers Conference" }], units: { offense: [], defense: [], specialTeams: [] } as unknown as LeagueFacts["units"], maxPerSide: 3 };
const HERONS = team("T07", "Cobalt Bay", "Herons", "F", "South");

describe("F1: the Franchise row's note", () => {
  const save = { seed: 2026, phase: "draft", settings: { userTeam: "T07" }, teams: [team("T00", "A", "Loons"), HERONS] };

  it("reads the stored record defensively", () => {
    expect(readStoredFranchise(save)).toEqual({ seed: 2026, phase: "draft", team: HERONS });
    for (const bad of [null, 7, {}, { ...save, phase: "preseason" }, { ...save, settings: { userTeam: "T99" } }]) expect(readStoredFranchise(bad)).toBeNull();
  });

  it("short form, then the full form from the worker's replies", () => {
    const f = readStoredFranchise(save);
    if (f === null) throw new Error("no franchise");
    expect(shortFranchiseNote(f)).toBe("Herons, draft");
    expect(shortFranchiseNote({ ...f, phase: "complete" })).toBe("Herons, season complete");
    expect(fullFranchiseNote(f, "draft", { draft: { done: false, round: 12 } as never })).toBe("Herons, draft, round 12");
    expect(fullFranchiseNote(f, "draft", {})).toBe("Herons, draft");
    expect(fullFranchiseNote(f, "regularSeason", { season: { openWeek: 5 } as never, standings: { teams: [{ teamId: "T07", wins: 3, losses: 1, ties: 0 }] } as never })).toBe("Herons, week 5, 3-1");
    expect(fullFranchiseNote(f, "regularSeason", { season: { openWeek: 5 } as never, standings: { teams: [{ teamId: "T07", wins: 3, losses: 1, ties: 1 }] } as never })).toBe("Herons, week 5, 3-1-1");
    expect(fullFranchiseNote(f, "playoffs", { season: { openRound: 2 } as never, bracket: { rounds: [{ round: 1, name: "First" }, { round: 2, name: "Second" }] } as never })).toBe("Herons, Second");
    expect(fullFranchiseNote(f, "complete", {})).toBe("Herons, season complete");
  });

  it("F2c's body line says what is lost", () => {
    expect(replaceBody("Herons, week 5, 3-1", "Herons")).toBe("Week 5, 3-1. This can't be undone.");
    expect(replaceBody("", "Herons")).toBe("This can't be undone.");
  });

  it("FR2: the later save takes the highlight", () => {
    expect(laterSave(null, null)).toBeNull();
    expect(laterSave("", null)).toBe("continue");
    expect(laterSave(null, "")).toBe("franchise");
    expect(laterSave("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe("franchise");
    expect(laterSave("2026-12-03T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe("continue");
    // A quick save from before its time was stored counts as the older one.
    expect(laterSave("", "2026-12-02T00:00:00.000Z")).toBe("franchise");
    const m = S.titleScreen({ hasSave: true, storage: true, checking: false, franchise: { note: "Herons, draft" } });
    expect(m.rows[S.openingHighlight(m, "franchise")]?.label).toBe("Franchise");
    expect(m.rows[S.openingHighlight(m, "continue")]?.label).toBe("Continue");
    expect(m.rows[S.openingHighlight(m)]?.label).toBe("Continue");
  });

  it("the row: on while checking (with its note), off only when franchise data failed", () => {
    const row = (franchise: S.FranchiseRowState) => S.titleScreen({ hasSave: false, storage: true, franchise }).rows[2];
    expect(row({ checking: true })).toMatchObject({ key: "3", label: "Franchise", on: true, note: "checking for a saved franchise" });
    expect(row({ note: "Herons, draft" })).toMatchObject({ on: true, note: "Herons, draft" });
    expect(row({})).toMatchObject({ on: true });
    expect(row({ off: "franchise data didn't load" })).toMatchObject({ on: false, reason: "franchise data didn't load" });
  });
});

describe("F3 and F4: setup words", () => {
  it("ordinals and the slot preview from the slotPicks reply", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 58, 71, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "58th", "71st", "101st", "111th"]);
    expect(slotPreview([7, 58, 71, 135])).toBe("You pick 7th in round 1, 58th overall in round 2, 71st in round 3.");
  });

  it("the lines under the rows use the league's counts", () => {
    expect(setupLines({ teams: 32, league: LEAGUE, slot: "random", picks: null })).toEqual([
      "Snake draft: 32 teams, 53 rounds. The order reverses every round.",
      "With a random position you find out when the draft opens.",
      "The seed sets the player pool, the teams, a random draft order and the schedule.",
    ]);
    expect(setupLines({ teams: 32, league: LEAGUE, slot: 7, picks: [7, 58, 71] })[1]).toBe("You pick 7th in round 1, 58th overall in round 2, 71st in round 3.");
  });

  it("the draft position steps Random, 1 ... teams, wrapping both ways", () => {
    expect(stepSlot("random", 32, 1)).toBe(1);
    expect(stepSlot("random", 32, -1)).toBe(32);
    expect(stepSlot(32, 32, 1)).toBe("random");
    expect(stepSlot(7, 32, -1)).toBe(6);
  });

  it("FR23: a new seed keeps the team by name, whatever its id, only when the name is in the new league", () => {
    const teams = [team("T00", "Ash", "Loons"), HERONS];
    expect(keepTeam(HERONS, teams)).toEqual({ team: HERONS, moved: null });
    // The same team under another id and division: the new league's own entry is chosen.
    expect(keepTeam(team("T30", "Cobalt Bay", "Herons", "P", "East"), teams)).toEqual({ team: HERONS, moved: null });
    expect(keepTeam(team("T07", "Cobalt Bay", "Comets"), teams)).toEqual({ team: teams[0], moved: "The Comets aren't in this league. Your team is now the Loons." });
    expect(keepTeam(null, teams)).toEqual({ team: teams[0], moved: null });
  });

  it("team words, color slot, groups and letter jumps", () => {
    expect(teamLine(HERONS, LEAGUE)).toBe("Cobalt Bay Herons, Founders Conference, South");
    // The nickname's fixed slot whatever the id; an unknown nickname takes the id's number mod 8.
    expect(teamSlot("T07", "Herons")).toBe(2);
    expect(teamSlot("T31", "Herons")).toBe(2);
    expect(teamSlot("T07", "Thunderbirds")).toBe(7);
    expect(teamSlot("T31", "Thunderbirds")).toBe(7);
    expect(teamSlot("T12", "Thunderbirds")).toBe(4);
    const teams = [team("T00", "Ash", "A"), team("T01", "Birch", "B"), team("T02", "Bay", "C", "F", "South"), team("T03", "Cedar", "D", "P")];
    expect(divisionGroups(teams, LEAGUE).map((g) => [g.heading, g.teams.length])).toEqual([
      ["Founders Conference, North", 2],
      ["Founders Conference, South", 1],
      ["Pioneers Conference, North", 1],
    ]);
    expect(jumpToLetter(teams, 0, "b")).toBe(1);
    expect(jumpToLetter(teams, 1, "B")).toBe(2);
    expect(jumpToLetter(teams, 2, "b")).toBe(1);
    expect(jumpToLetter(teams, 0, "z")).toBe(0);
  });
});

describe("FR1 (slice 1): the new screens' choice and decision caps", () => {
  const models: S.ScreenModel[] = [
    S.titleScreen({ hasSave: true, storage: true, franchise: { note: "Herons, draft" } }),
    S.titleScreen({ hasSave: false, storage: true, franchise: { off: "franchise data didn't load" } }),
    S.franchiseEntryScreen({ note: "Herons, draft, round 1", nickname: "Herons", seed: 2026 }),
    S.franchiseReplaceScreen({ nickname: "Herons", body: "Draft, round 1. This can't be undone." }),
    S.franchiseSaveErrorScreen("damaged"),
    S.franchiseSaveErrorScreen("unknownVersion"),
    S.newFranchiseScreen({ team: "Cobalt Bay Herons, Founders Conference, South", slot: "random", seed: 1, ready: true }),
    S.newFranchiseScreen({ team: null, slot: 7, seed: 1, ready: false }),
    S.newFranchiseScreen({ team: "x", slot: 7, seed: 1, ready: true, building: true }),
    S.pickTeamScreen({ empty: false }),
    S.pickTeamScreen({ empty: true }),
    S.franchiseRouteScreen({ phase: "draft" }),
    S.franchiseRouteScreen({ phase: "season" }),
  ];
  const DECISIONS = new Set(["franchiseNew", "startDraft"]);
  it.each(models.map((m) => [m.id, m] as const))("%s", (_id, m) => {
    expect(m.rows.length).toBeLessThanOrEqual(7);
    expect(new Set(m.rows.map((r) => r.key)).size).toBe(m.rows.length);
    expect(m.rows.filter((r) => DECISIONS.has(r.action)).length).toBeLessThanOrEqual(5);
    for (const r of m.rows) if (!r.on) expect(r.reason, `${m.id} ${r.label}`).toBeTruthy();
  });

  it("the screen table's counts: F2 3, F2c 2, F3 5, F4 2", () => {
    expect(S.franchiseEntryScreen({ nickname: "Herons", seed: 1 }).rows.map((r) => r.label)).toEqual(["Continue", "New franchise", "Back"]);
    expect(S.franchiseReplaceScreen({ nickname: "Herons", body: "" }).rows.map((r) => r.label)).toEqual(["Replace and start new", "Back"]);
    expect(S.newFranchiseScreen({ team: null, slot: "random", seed: 1, ready: true }).rows.map((r) => r.label)).toEqual(["Your team", "Draft position", "Seed", "Start the draft", "Back"]);
    expect(S.pickTeamScreen({ empty: false }).rows).toHaveLength(2);
  });
});

// ---------------------------------------------------------------- the flow through the App

installFakeDom();

// The quick save's write resolves at once here (no IndexedDB in Node): persist() then records its time.
vi.mock("../src/ui/storage", async (orig) => ({ ...(await orig<typeof import("../src/ui/storage")>()), writeSave: () => Promise.resolve() }));

function frontApp(o: { storage?: boolean } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const sent: FranchiseRequest[] = [];
  const ids: (number | undefined)[] = [];
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: { t: string; id?: number; req?: FranchiseRequest }) => {
        if (m.t !== "franchise" || m.req === undefined) return;
        sent.push(m.req);
        ids.push(m.id);
      },
    },
    storage: o.storage ?? false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
  });
  // The worker answers in the order asked and echoes each request's id: a reply carries the oldest unanswered one.
  const reply = (res: FranchiseReply): void => hh.call("onWorker", { t: "franchise", id: ids.shift(), res });
  const top = (): { id: string } & Record<string, unknown> => (hh.app["stack"] as ({ id: string } & Record<string, unknown>)[]).at(-1) as { id: string } & Record<string, unknown>;
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const press = (key: string): void => hh.call("pick", key);
  // Slice 2: the draft room asks for more on opening (teams, the preview); a test that moves on drops them unanswered.
  const drop = (): void => void ids.splice(0);
  return { app: hh.app, sent, reply, top, model, press, drop };
}

/** The draft room's least view: the user on the clock at the first pick, an empty board (slice 2 opens on it). */
const roomView = (round: number): never => ({ done: false, round, userOnClock: true, overallPick: 1, pickInRound: 1, seed: 2026, userTeam: "T00", picks: [], available: [], availableCount: 0, summaries: [], user: { targets: [], targetsAvailable: [], mustFill: [], everyPickMustFill: false, requiredLeft: 0, positions: {} } }) as never;

const LEAGUE_TEAMS = [team("T00", "Ash", "Loons"), team("T01", "Birch", "Otters"), HERONS];

describe("slice 1 flow: Franchise, setup, Start the draft, the draft room", () => {
  it("with no franchise, 3 opens the setup; Start sends create with the quick-play settings, then save, then the route", () => {
    const a = frontApp();
    a.app["frState"] = undefined;
    (a.app as unknown as { fr: { record: null } }).fr.record = null;
    a.press("3");
    expect(a.top().id).toBe("franchiseNew");
    const seed = (a.sent.at(-1) as { op: string; seed: number }).seed;
    expect(a.sent.at(-1)).toEqual({ op: "teams", seed });
    expect(a.model().rows[3]).toMatchObject({ label: "Start the draft", on: false });
    a.reply({ op: "teams", seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    expect(a.model().rows[0]?.note).toBe("Ash Loons, Founders Conference, North");
    expect(a.model().rows[3]).toMatchObject({ on: true });
    // Draft position: Enter cycles, and a number asks the worker for its picks.
    a.press("2");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 1 });
    a.reply({ op: "slotPicks", slot: 1, picks: [1, 64, 65] });
    a.press("4");
    expect(a.sent.at(-1)).toEqual({ op: "create", seed, userTeam: "T00", draftSlot: 1, standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS });
    expect(a.model().rows[3]).toMatchObject({ on: false });
    a.reply({ op: "opened", seed, userTeam: "T00", phase: "draft", userGame: "none", warnings: [] });
    expect(a.sent.at(-1)).toEqual({ op: "save" });
    const state = { seed, phase: "draft", settings: { userTeam: "T00" }, teams: LEAGUE_TEAMS };
    a.reply({ op: "saved", save: state as never });
    // Slice 2: the draft phase lands in the draft room (F5), which asks for the draft view.
    expect(a.top()).toMatchObject({ id: "draft" });
    expect(a.sent.at(-1)).toEqual({ op: "draftView" });
    a.reply({ op: "draft", view: roomView(1), picks: [] });
    a.app["stack"] = [{ id: "title" }];
    expect(a.model().rows[2]).toMatchObject({ label: "Franchise", note: "Loons, draft, round 1" });
  });

  it("FR23: a new seed that drops the team moves to the first team and says so", () => {
    const a = frontApp();
    (a.app as unknown as { fr: { record: null } }).fr.record = null;
    a.press("3");
    let seed = (a.sent.at(-1) as { seed: number }).seed;
    a.reply({ op: "teams", seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    const f = a.top()["f"] as { team: FranchiseTeam };
    f.team = HERONS;
    a.press("3");
    seed = (a.sent.at(-1) as { seed: number }).seed;
    a.reply({ op: "teams", seed, teams: [team("T00", "Elm", "Comets"), team("T07", "Cobalt Bay", "Kings")], league: LEAGUE });
    expect(f.team.nickname).toBe("Comets");
    expect(a.app["status"]).toBe("The Herons aren't in this league. Your team is now the Comets.");
  });

  it("FR3: with a franchise, 3 opens the entry; New franchise passes F2c, which opens on Esc Back", () => {
    const a = frontApp();
    const fr = (a.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["record"] = { writtenAt: "2026-12-01T00:00:00.000Z", save: {} };
    fr["stored"] = { seed: 2026, phase: "draft", team: HERONS };
    a.press("3");
    expect(a.top().id).toBe("franchise");
    expect(a.model().rows[1]).toMatchObject({ label: "New franchise", note: "replaces the Herons franchise" });
    a.press("2");
    expect(a.top().id).toBe("franchiseReplace");
    expect(a.model().title).toBe("Replace the Herons franchise?");
    expect(a.model().rows[a.app["highlight"] as number]?.key).toBe("Esc");
    a.press("1");
    expect(a.top().id).toBe("franchiseNew");
    expect((a.app["stack"] as { id: string }[]).map((x) => x.id)).toEqual(["title", "franchise", "franchiseNew"]);
  });

  it("Continue sends load and lands in the draft room; a loadError shows the franchise save error", () => {
    const a = frontApp();
    const fr = (a.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["record"] = { writtenAt: "", save: { x: 1 } };
    fr["stored"] = { seed: 2026, phase: "draft", team: HERONS };
    a.press("3");
    a.press("1");
    expect(a.sent.at(-1)).toEqual({ op: "load", save: { x: 1 } });
    a.reply({ op: "opened", seed: 2026, userTeam: "T07", phase: "draft", userGame: "none", warnings: [] });
    // Slice 2: the draft room; its draftView also feeds the note.
    expect(a.top()).toMatchObject({ id: "draft" });
    expect(a.sent.at(-1)).toEqual({ op: "draftView" });
    a.reply({ op: "draft", view: roomView(3), picks: [] });
    a.drop();
    a.app["stack"] = [{ id: "title" }, { id: "franchise" }];
    a.press("1");
    a.reply({ op: "loadError", reason: "damaged", message: "bad" });
    expect(a.top()).toMatchObject({ id: "franchiseSaveError", reason: "damaged" });
    expect(a.model().rows.map((r) => r.label)).toEqual(["New franchise", "Main menu"]);
  });

  it("franchise data that failed to load turns the row off with its reason", () => {
    const a = frontApp();
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 1 }, "probe");
    a.reply({ op: "error", request: "teams", error: { code: "noFranchiseData", file: "data/franchise/league.json", message: "bad" } });
    expect(a.model().rows[2]).toMatchObject({ label: "Franchise", on: false, reason: "franchise data didn't load" });
  });
});

describe("review fixes: FR2 across a quick-save write, reply ids, the draft position while a seed loads, the silent first fallback", () => {
  it("FR2: a quick save written this session takes the highlight back from an older franchise", async () => {
    const a = frontApp({ storage: true });
    a.app["hasSave"] = true;
    const fr = (a.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["record"] = { writtenAt: "2026-12-05T00:00:00.000Z", save: {} };
    fr["stored"] = { seed: 1, phase: "draft", team: HERONS };
    fr["quickWrittenAt"] = "2026-11-28T00:00:00.000Z";
    const highlightRow = (): string | undefined => a.model().rows[S.openingHighlight(a.model(), (a.app as unknown as { laterSaveRow: () => "continue" | "franchise" | null }).laterSaveRow())]?.label;
    expect(highlightRow()).toBe("Franchise");
    (a.app as unknown as { persist: (s: unknown) => void }).persist({ seed: 1 });
    await Promise.resolve();
    await Promise.resolve();
    expect(highlightRow()).toBe("Continue");
  });

  it("a reply finds its own request by id: a sim error for one request leaves the others waiting; an unknown id changes nothing", () => {
    const a = frontApp();
    const ids: number[] = [];
    (a.app as unknown as { client: { send: (m: { id?: number }) => void } }).client.send = (m) => ids.push(m.id as number);
    const send = (req: FranchiseRequest, intent: string): void => (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend(req, intent);
    send({ op: "teams", seed: 1 }, "probe");
    send({ op: "load", save: {} }, "note");
    expect(new Set(ids).size).toBe(2);
    const onWorker = (m: unknown): void => (a.app as unknown as { onWorker: (m: unknown) => void }).onWorker(m);
    Object.assign(a.app, { showSimError: () => undefined });
    onWorker({ t: "simError", error: { name: "Error", message: "x", seed: null, playCount: null }, franchiseId: ids[1] });
    onWorker({ t: "franchise", id: 999, res: { op: "error", request: "teams", error: { code: "noFranchiseData", file: "f", message: "m" } } });
    expect(a.model().rows[2]?.on).toBe(true);
    onWorker({ t: "franchise", id: ids[0], res: { op: "error", request: "teams", error: { code: "noFranchiseData", file: "f", message: "m" } } });
    expect(a.model().rows[2]).toMatchObject({ on: false, reason: "franchise data didn't load" });
  });

  it("Left and Right while a new seed's teams load step through the known team count, not back to Random", () => {
    const a = frontApp();
    (a.app as unknown as { fr: { record: null } }).fr.record = null;
    a.press("3");
    const seed = (a.sent.at(-1) as { seed: number }).seed;
    a.reply({ op: "teams", seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    a.press("2");
    a.press("2");
    const f = a.top()["f"] as { slot: unknown; teams: unknown };
    expect(f.slot).toBe(2);
    a.press("3");
    expect(f.teams).toBeNull();
    a.press("2");
    expect(f.slot).toBe(3);
  });

  it("F3 row 1: on opening, a last-coached team missing from the league falls back to the first team silently", () => {
    const a = frontApp();
    const fr = (a.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["record"] = null;
    fr["stored"] = { seed: 1, phase: "complete", team: team("T09", "Gone", "Ghosts") };
    a.app["status"] = "";
    a.press("3");
    const seed = (a.sent.at(-1) as { seed: number }).seed;
    a.reply({ op: "teams", seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    expect((a.top()["f"] as { team: FranchiseTeam }).team.nickname).toBe("Loons");
    expect(a.app["status"]).toBe("");
  });
});
