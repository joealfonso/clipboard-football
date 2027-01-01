/** Unit tests for the player card (docs/specs/m2-player-cards.md): its columns, its words and what a running play hides. */

import type { SeasonLine } from "@clipboard-football/shared";
import type { Matchup } from "../src/engine/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import { lineOrNone, otherStats, playerCard, portraitGrid, seasonPart, statCells, statColumns, type PlayerCardModel, type SeasonReply } from "../src/ui/playerCard";
import { appHarness, type FakeEl, installFakeDom } from "./fake-dom";

beforeAll(() => installFakeDom());

const passing = { completions: 12, attempts: 19, yards: 1143, touchdowns: 1, interceptions: 0, sacked: 2, sackYards: 11 };
const ink = { fill: "#123456", ring: "#FFFFFF" };
const model = (over: Partial<PlayerCardModel>): PlayerCardModel => ({ name: "Al Smith", position: "QB", number: 7, overall: 80, team: { nickname: "Foxes", block: ink, figure: ink }, facts: [], ratingsHead: "Ratings", ratings: [{ label: "Speed", value: 76, rank: "11th" }], ...over });
const text = (m: PlayerCardModel): string[] => (playerCard(m, 1) as unknown as FakeEl[]).map((e) => e.textContent);

describe("the stat table", () => {
  it("shows a passer's columns, thousands marked, and the other groups in words", () => {
    expect(statColumns("QB").map((c) => c.head)).toEqual(["CMP", "ATT", "YDS", "TD", "INT", "SCK"]);
    expect(statCells("QB", { passing })).toEqual(["12", "19", "1,143", "1", "0", "2"]);
    expect(otherStats("QB", { passing, rushing: { attempts: 1, yards: 3, touchdowns: 1, long: 3 } })).toBe("1 carry, 3 yards, 1 TD");
  });

  it("dashes a man's own columns when his only stat is another group's", () => {
    expect(new Set(statCells("WR", { rushing: { attempts: 1, yards: 3, touchdowns: 0, long: 3 } }))).toEqual(new Set(["-"]));
  });

  it("bands the game's row only beside a season row", () => {
    const band = (m: PlayerCardModel): number => (playerCard(m, 1) as unknown as FakeEl[]).flatMap((e) => e.querySelectorAll(".band")).length;
    expect(band(model({ game: { passing } }))).toBe(0);
    expect(band(model({ game: { passing }, season: { line: { passing }, kept: true, caption: "Regular season." } }))).toBe(1);
  });

  it("names a blocker's missing stats, and leaves out an unknown number, team or overall", () => {
    expect(text(model({ position: "OL", game: "none" })).join("|")).toContain("Blocking stats aren't kept.");
    expect(text(model({ position: "OL" })).join("|")).not.toContain("Blocking stats aren't kept.");
    expect(text(model({ number: null, team: null, overall: null }))[0]).toBe("Al SmithQB");
  });
});

const reply = (players: Readonly<Record<string, SeasonLine>>, kept = true): SeasonReply => ({ from: null, kept, players });

describe("the season row", () => {
  it("has words for each state", () => {
    expect(seasonPart("a", null, false).line).toBe("loading");
    expect(seasonPart("a", "failed", false).line).toBe("failed");
    expect(lineOrNone(undefined)).toBe("none");
  });

  it("drops the row, not the reason, when the save kept no stats", () => {
    expect(seasonPart("a", reply({}, false), false)).toMatchObject({ kept: false, caption: "This season started before stats were kept." });
  });
});

describe("the franchise roster card and the draft", () => {
  const card = (fr: object): { text: string; asked: string[] } => {
    const h = appHarness({ matchup: { seed: 1 } as unknown as Matchup, human: "home" });
    const asked: string[] = [];
    const man = { id: "p1", name: "Al Smith", position: "QB", number: 7, overall: 80, ratings: {}, skills: {} };
    const top = { id: "fCard", players: [man], index: 0, teamId: "T01" };
    const roster = { id: "fRoster", teamId: "T01", unit: 0, sel: 0, summary: null, season: reply({ p1: { starts: 3, passing: { ...passing, rating: 90 } } }) };
    Object.assign(h.app, { frState: fr, stack: [roster, top], seasonTeam: () => undefined, cardPixels: () => 1, frSend: (q: { op: string }) => asked.push(q.op) });
    h.call("askRoster", "T01");
    return { text: h.call<FakeEl[]>("franchiseCardBody", top).map((e) => e.textContent).join(" "), asked };
  };

  it("neither asks for the season nor shows it until the draft is over", () => {
    const during = card({ season: null, room: { recap: null } });
    expect(during.asked).toEqual(["teamSummary"]);
    expect(during.text).toContain("Al Smith");
    expect(during.text).not.toMatch(/season|1,143/i);
    const after = card({ season: null, room: { recap: {} } });
    expect(after.asked).toEqual(["teamSummary", "teamStats"]);
    expect(after.text).toMatch(/This season.*1,143.*Regular season\. 3 starts\./);
  });
});

describe("the portrait", () => {
  it("is 10 by 10 for every build", () => {
    for (const pos of ["QB", "WR", "OL"]) {
      const g = portraitGrid(pos);
      expect([g.length, ...new Set(g.map((r) => r.length))]).toEqual([10, 10]);
    }
  });
});

describe("a running play (PC5)", () => {
  const setup = (over: Record<string, unknown>) => {
    const h = appHarness({ matchup: { seed: 1, gameType: "regularSeason" } as unknown as Matchup, human: "home" });
    const app = h.app as unknown as Record<string, unknown>;
    Object.assign(app, over);
    return h;
  };
  const line = { id: "p1", passing };
  const events = [{ t: "play" }];
  const game = { events, matchup: { seed: 1 } };

  it("never shows the line while the play runs, even one that arrived for this event count", () => {
    const h = setup({ game, animating: true, box: { seed: 1, events: 1, players: [line] } });
    expect(h.call("gameLine", "p1")).toBe("after");
  });

  it("shows only a line for this event count once it ends", () => {
    expect(setup({ game, animating: false, box: { seed: 1, events: 0, players: [line] } }).call("gameLine", "p1")).toBe("loading");
    expect(setup({ game, animating: false, box: { seed: 1, events: 1, players: [line] } }).call("gameLine", "p1")).toMatchObject({ passing });
  });

  it("holds back season totals the worker answered after the running game had ended", () => {
    const p1: SeasonLine = { starts: 3, passing: { ...passing, rating: 90 } };
    const h = setup({ animating: true, frSend: () => 5, franchisePlay: () => ({ result: {} }), render: () => undefined });
    const app = h.app as unknown as Record<string, unknown>;
    const res = { op: "teamStats", teamId: 4, kept: true, players: { p1 } };
    h.call("askCardSeason", 4);
    h.call("onCardStats", 9, res);
    expect((app["cardSeason"] as { reply: unknown }).reply).toBeNull();
    h.call("onCardStats", 5, res);
    const g = { matchup: { gameType: "regularSeason" }, state: { phase: "scrimmage" } };
    // The same words as a reply still on its way: nothing tells that the game is ending.
    expect(h.call("gameSeason", g, "p1")).toEqual(seasonPart("p1", null, true));
    expect(h.call("gameSeason", g, "p1")).toMatchObject({ line: "loading" });
    expect(h.call("gameSeason", { ...g, state: { phase: "final" } }, "p1")).toMatchObject({ line: { passing: { yards: 1143 } } });
  });
});

describe("a rebuild of the open card (a reply arriving)", () => {
  /** The card's box with a dialog and its footer buttons, and render()'s steps around a rebuild. */
  const setup = () => {
    const h = appHarness({ matchup: { seed: 1 } as unknown as Matchup, human: "home" });
    const app = h.app as unknown as Record<string, unknown>;
    const doc = (globalThis as unknown as { document: { activeElement: FakeEl | null } }).document;
    const make = (): FakeEl => {
      const el = (t: string): FakeEl => document.createElement(t) as unknown as FakeEl;
      const card = el("section");
      card.className = "mark-card";
      card.setAttribute("data-player", app["markCard"] as string);
      for (let i = 0; i < 3; i++) {
        const b = el("button");
        b.className = "bar-btn";
        card.append(b);
      }
      return card;
    };
    app["markCard"] = "p1";
    h.markCard.replaceChildren(make());
    const rebuild = (): void => {
      const was = h.call("markCardHeld");
      h.markCard.replaceChildren(...(app["markCard"] === null ? [] : [make()]));
      h.markCard.scrollTop = 0;
      h.call("keepMarkCard", was);
    };
    const focused = (): string[] => h.markCard.all().filter((e) => e.focused).map((e) => `${e.classes[0]}${e.classes[0] === "bar-btn" ? h.markCard.querySelectorAll(".bar-btn").indexOf(e) : ""}`);
    return { h, app, doc, rebuild, focused };
  };

  it("puts focus back on the same footer button, or on the dialog", () => {
    const { h, doc, rebuild, focused } = setup();
    doc.activeElement = h.markCard.querySelectorAll(".bar-btn")[1] as FakeEl;
    rebuild();
    expect(focused()).toEqual(["bar-btn1"]);
    doc.activeElement = h.markCard.querySelector(".mark-card");
    rebuild();
    expect(focused()).toEqual(["mark-card"]);
    doc.activeElement = null;
  });

  it("never pulls focus in from elsewhere, nor into a closed card", () => {
    const { h, app, doc, rebuild, focused } = setup();
    doc.activeElement = h.panel;
    rebuild();
    expect(focused()).toEqual([]);
    doc.activeElement = h.markCard.querySelector(".mark-card");
    app["markCard"] = null;
    rebuild();
    expect(focused()).toEqual([]);
    doc.activeElement = null;
  });

  it("keeps the scroll for the same man, and starts a new one, or a card opened again, at the top", () => {
    const { h, app, rebuild } = setup();
    h.markCard.scrollTop = 40;
    rebuild();
    expect(h.markCard.scrollTop).toBe(40);
    app["markCard"] = "p2";
    rebuild();
    expect(h.markCard.scrollTop).toBe(0);
    h.markCard.scrollTop = 40;
    app["markCard"] = null;
    rebuild();
    // The browser keeps an emptied box's scroll until it is laid out.
    h.markCard.scrollTop = 40;
    app["markCard"] = "p2";
    rebuild();
    expect(h.markCard.scrollTop).toBe(0);
  });
});
