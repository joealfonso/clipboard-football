// The front office's words (docs/specs/m6a-screens-build.md, sections 3 to 5): SA11 for the move
// codes, the free agents' order and place, the sheet's lines and the hub's note.

import { describe, expect, it } from "vitest";
import type { FreeAgent, MoveAnswer, PlayerView, Position, TeamSummary } from "@clipboard-football/shared";
import type { RosterFacts, SeasonView } from "../src/engine/protocol";
import { cutLines, cutOff, freeAgentsScreen, freeLineName, freeLines, hubOffice, leagueOnly, moveFault, moveOff, noFreeText, placeOn, savedMovesOn, sentence, type MyTeam } from "../src/ui/office";

const words = { nick: (id: string) => (id === "T04" ? "Comets" : id), phase: "regularSeason" as const };

describe("SA11: every move answer in words", () => {
  const table: readonly (readonly [MoveAnswer, string | null, ("complete" | "playoffs")?])[] = [
    [{ code: "accepted" }, null],
    [{ code: "movesOff" }, "this franchise has no signings or cuts"],
    [{ code: "windowClosed", reason: "draft", openWeek: null }, "the draft isn't over"],
    [{ code: "windowClosed", reason: "weekInProgress", openWeek: 4 }, "finish this week's games first"],
    [{ code: "windowClosed", reason: "postseason", openWeek: null }, "closed for the playoffs", "playoffs"],
    [{ code: "windowClosed", reason: "postseason", openWeek: null }, "the season is complete", "complete"],
    [{ code: "gameInProgress", gameId: "g" }, "finish or quit your game first"],
    [{ code: "badMove", reason: "noPlayer" }, "this move can't be made"],
    [{ code: "badMove", reason: "badId" }, "this move can't be made"],
    [{ code: "badMove", reason: "samePlayer" }, "this move can't be made"],
    [{ code: "unknownPlayer", playerId: "p" }, "this move can't be made"],
    [{ code: "notYourPlayer", playerId: "p", teamId: "T00" }, "this move can't be made"],
    [{ code: "notFree", playerId: "p", teamId: "T04" }, "he's with the Comets now"],
    [{ code: "cutThisSeason", playerId: "p" }, "you cut him this season"],
    [{ code: "rosterFull", count: 54, rosterSize: 53 }, "you'd have 54 players, the most is 53"],
    [{ code: "positionMax", position: "RB", count: 7, max: 6 }, "you'd have 7 running backs, the most is 6"],
    [{ code: "positionMin", position: "TE", count: 1, min: 2 }, "you need 2 tight ends"],
    [{ code: "positionMin", position: "K", count: 0, min: 1 }, "you need 1 kicker"],
    [{ code: "noJerseyNumber", teamId: "T00", playerId: "p", position: "RB" }, "no free number for him"],
  ];
  it("gives the spec's reason for each code and sub-reason", () => {
    for (const [answer, text, phase] of table) expect(moveOff(answer, { ...words, phase: phase ?? words.phase }), JSON.stringify(answer)).toBe(text);
  });
  it("a refusal as a status line, and the codes that are app faults", () => {
    expect(sentence("finish this week's games first")).toBe("Finish this week's games first.");
    expect(new Set(table.filter(([a]) => moveFault(a)).map(([a]) => a.code))).toEqual(new Set(["movesOff", "badMove", "unknownPlayer", "notYourPlayer"]));
  });
});

const man = (id: string, overall: number, position: Position = "RB"): PlayerView => ({ id, name: `Ann ${id.toUpperCase()}`, position, number: 1, overall, ratings: {} as PlayerView["ratings"], skills: {} });
const team = (players: readonly PlayerView[], o: { hurt?: readonly string[]; byUser?: boolean; min?: number } = {}): MyTeam => ({
  summary: { playerCount: players.length, positions: { RB: { position: "RB", players, count: players.length, min: o.min ?? 1, target: 4, max: 6 } }, averages: { offense: 80.1, defense: 70, specialTeams: 70 } } as unknown as TeamSummary,
  facts: { depth: true, hurt: (o.hurt ?? []).map((playerId) => ({ playerId, gamesLeft: 3, outForSeason: false, playsHurt: false })), order: { byUser: o.byUser === true ? ["RB"] : [], closed: null } } as unknown as RosterFacts,
});
const free = (id: string, overall: number, depthRank: number, extra: Partial<FreeAgent> = {}): FreeAgent => ({ ...man(id, overall), depthRank, cutThisSeason: false, ...extra }) as unknown as FreeAgent;

describe("free agents", () => {
  it("the place counts him and the men who can play", () => {
    const roster = [man("a", 90), man("b", 80), man("c", 70)];
    expect(placeOn(free("x", 75, 3), team(roster))).toEqual({ place: 3, of: 4 });
    expect(placeOn(free("x", 75, 3), team(roster, { hurt: ["a"] }))).toEqual({ place: 2, of: 3 });
    // In the user's order he goes ahead of the first man with a lower overall, else last.
    const his = [man("c", 70), man("a", 90), man("b", 80)];
    expect(placeOn(free("x", 75, 3), team(his, { byUser: true }))).toEqual({ place: 1, of: 4 });
    expect(placeOn(free("x", 60, 4), team(his, { byUser: true }))).toEqual({ place: 4, of: 4 });
  });
  it("keeps the board's order, or goes by place; men who are out and those he cut are last", () => {
    const mine = team([man("a", 90), man("b", 80)]);
    const list = [free("out", 95, 1, { gamesLeft: 3, outForSeason: false }), free("cut", 92, 1, { cutThisSeason: true }), free("x", 85, 2), free("k", 82, 1, { position: "K" }), free("gone", 81, 2, { gamesLeft: 9, outForSeason: true })];
    const withK = { ...mine, summary: { ...mine.summary, positions: { ...mine.summary.positions, K: { ...mine.summary.positions.RB, players: [] } } } };
    expect(freeLines(list, withK, "All", "overall").map((l) => [l.p.id, l.team])).toEqual([["x", "2nd of 3"], ["out", "Out 3 games"], ["cut", "You cut him"], ["gone", "Out for the season"]]);
    expect(freeLines(list, withK, "All", "place").map((l) => l.p.id)).toEqual(["x", "out", "cut", "gone"]);
    expect(freeLines(list, withK, "K", "overall").map((l) => l.p.id)).toEqual(["k"]);
    expect(freeLines(list, withK, "P", "overall")).toEqual([]);
    expect(freeLines(list, withK, "RB", "overall").map(freeLineName)[0]).toBe("Ann X, running back, overall 85, 2nd of 3 on your team.");
  });
  it("says why there is no list", () => {
    expect(noFreeText("K", false)).toBe("No free kickers.");
    expect(noFreeText("K", true)).toBe("Couldn't load free agents. Go back and try again.");
    for (const state of ["waiting", "failed"] as const) expect(freeAgentsScreen({ tab: "All", sort: "overall", state, empty: true }).rows.find((r) => r.key === "S")?.on).toBe(false);
  });
});

describe("the cut sheet's lines", () => {
  const roster = [man("a", 90), man("b", 80), man("c", 70)];
  const lines = (id: string, o: { hurt?: string[]; guy?: string } = {}): string[] => {
    const before = team(roster, o);
    const after = team(roster.filter((p) => p.id !== id), o);
    const summary = { ...after.summary, averages: { ...after.summary.averages, offense: 79.6 } };
    return cutLines({ cut: roster.find((p) => p.id === id) as PlayerView, team: before, preview: { answer: { code: "accepted" }, before: before.summary, after: summary, moves: [] }, guy: o.guy ?? null });
  };
  it("name his place, who has it then, the change, and what can't be undone", () => {
    expect(lines("b")).toEqual(["RB 80, 2nd at RB.", "A. C, 70, moves up to 2nd.", "You'd have 2 running backs. Offense 80.1 to 79.6.", "You can't sign him back this season."]);
    expect(lines("c")[1]).toBe("He was last at RB.");
    expect(lines("a", { hurt: ["a"] }).slice(0, 2)).toEqual(["RB 90. Out 3 games.", "You'd have 2 running backs. Offense 80.1 to 79.6."]);
    expect(lines("b", { guy: "Dan Okafor" }).at(-1)).toBe("Okafor is your guy. If you cut him, you'll pick another.");
  });
  it("a position at its minimum can't lose a man", () => {
    const open = { phase: "regularSeason", inProgress: null, openWeek: 1, schedule: [], playoffGames: [], results: [], playoffResults: [] } as unknown as SeasonView;
    expect(cutOff(open, team(roster, { min: 3 }).summary, roster[0] as PlayerView)).toBe("you need 3 running backs");
    expect(cutOff(open, team(roster, { min: 2 }).summary, roster[0] as PlayerView)).toBeNull();
    expect(cutOff(null, team(roster).summary, roster[0] as PlayerView)).toBe("loading the season");
  });
});

describe("the hub's row and the switch", () => {
  const view = (o: Partial<SeasonView>): SeasonView => ({ phase: "regularSeason", tradeClosed: null, afterWeek: 9, inProgress: null, ...o }) as SeasonView;
  it("counts open spots, then says whether trades are open", () => {
    expect(hubOffice(view({}), 53, 53)).toEqual({ open: true, note: "Trades open until after week 9." });
    expect(hubOffice(view({}), 52, 53)).toEqual({ open: true, note: "1 open roster spot. Trades open until after week 9." });
    expect(hubOffice(view({ tradeClosed: { code: "windowClosed", reason: "deadlinePassed", openWeek: 11, afterWeek: 9 } }), 51, 53)).toEqual({ open: true, note: "2 open roster spots. Trading closed after week 9." });
    expect(hubOffice(null, 52, 53)).toEqual({ open: false, reason: "loading the season" });
    expect(hubOffice(view({ phase: "playoffs" }), 52, 53)).toEqual({ open: false, reason: "closed for the playoffs" });
    expect(hubOffice(view({ phase: "complete" }), 52, 53)).toEqual({ open: false, reason: "the season is complete" });
  });
  it("reads a stored save defensively, and forgets another franchise's switch", () => {
    expect(savedMovesOn({ settings: { office: { moves: true } } })).toBe(true);
    for (const s of [null, undefined, 3, {}, { settings: null }, { settings: {} }, { settings: { office: { moves: "yes" } } }]) expect(savedMovesOn(s)).toBe(false);
    expect(leagueOnly({ rounds: 53, movesOn: true } as never)).toEqual({ rounds: 53 });
  });
});
