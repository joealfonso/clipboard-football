/**
 * Spec tests for the player card (docs/specs/m2-player-cards.md), criteria PC1 to PC10 and PC14 to PC16
 * as far as node can check them, through the real App on the fake DOM. Layout (PC11 to PC13) needs a
 * browser. The column table and the words are copied from the spec, never read from the code.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Matchup, ToWorker } from "../src/engine/protocol";
import { teamScene, type FieldScene } from "../src/ui/field";
import { PLAYER_GRIDS } from "../src/ui/playerGrids";
import { resolvePalette, rgbaOf, type FigureInk } from "../src/ui/sprites";
import { clashes, fieldInk, matchupInk, setTeamColors, teamInk } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { drafted, ME, prepare, Rig, worker } from "./m5-roster-spec-support";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 90_000 });

/** Each canvas's last painted pixels. */
const painted = new WeakMap<object, { width: number; height: number; data: Uint8ClampedArray }>();

beforeAll(() => {
  installFakeDom();
  const doc = (globalThis as unknown as { document: { createElement: (t: string) => FakeEl } }).document;
  const make = doc.createElement;
  doc.createElement = (t) => {
    const el = make(t);
    if (t === "canvas")
      Object.assign(el, {
        getContext: () => ({
          createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
          putImageData: (img: { width: number; height: number; data: Uint8ClampedArray }) => void painted.set(el, img),
        }),
      });
    return el;
  };
});
afterEach(() => {
  setTeamColors({});
  (window as { devicePixelRatio: number }).devicePixelRatio = 1;
});

// ---------------------------------------------------------------- the spec's tables

const C = (head: string, field: string, name: string): { head: string; field: string; name: string } => ({ head, field, name });
const PASSING = [C("CMP", "completions", "Completions"), C("ATT", "attempts", "Attempts"), C("YDS", "yards", "Yards"), C("TD", "touchdowns", "Touchdowns"), C("INT", "interceptions", "Interceptions"), C("SCK", "sacked", "Times sacked")];
const RUSHING = [C("CAR", "attempts", "Carries"), C("YDS", "yards", "Yards"), C("TD", "touchdowns", "Touchdowns"), C("LNG", "long", "Longest run")];
const RECEIVING = [C("TGT", "targets", "Targets"), C("REC", "catches", "Catches"), C("YDS", "yards", "Yards"), C("TD", "touchdowns", "Touchdowns"), C("LNG", "long", "Longest catch")];
const DEFENSE = [C("TKL", "tackles", "Tackles"), C("SCK", "sacks", "Sacks"), C("INT", "interceptions", "Interceptions"), C("FF", "forcedFumbles", "Forced fumbles"), C("FR", "recoveries", "Fumble recoveries")];
const KICKING = [C("FGM", "fieldGoalsMade", "Field goals made"), C("FGA", "fieldGoalAttempts", "Field goal attempts"), C("LNG", "long", "Longest field goal"), C("XPM", "extraPointsMade", "Extra points made"), C("XPA", "extraPointAttempts", "Extra point attempts")];
const PUNTING = [C("NO", "punts", "Punts"), C("YDS", "yards", "Yards"), C("AVG", "average", "Average yards")];
const TABLE: Record<string, [string, ReturnType<typeof C>[]]> = {
  QB: ["passing", PASSING],
  RB: ["rushing", RUSHING],
  WR: ["receiving", RECEIVING],
  TE: ["receiving", RECEIVING],
  DL: ["defense", DEFENSE],
  LB: ["defense", DEFENSE],
  CB: ["defense", DEFENSE],
  S: ["defense", DEFENSE],
  K: ["kicking", KICKING],
  P: ["punting", PUNTING],
};
const POSITIONS = [...Object.keys(TABLE), "OL"];

/** A group with a different number in every field, the first yards over a thousand. */
function group(position: string, base = 2): Record<string, number> {
  return Object.fromEntries((TABLE[position] as [string, ReturnType<typeof C>[]])[1].map((c, i) => [c.field, c.field === "average" ? 43.25 + base : c.field === "yards" ? 1000 + base : base + i]));
}
const shown = (position: string, g: Record<string, number>): string[] => (TABLE[position] as [string, ReturnType<typeof C>[]])[1].map((c) => (c.field === "average" ? (g[c.field] as number).toFixed(1) : (g[c.field] as number).toLocaleString("en-US")));
const lineFor = (position: string, base = 2): Record<string, unknown> => ({ [(TABLE[position] as [string, unknown])[0]]: group(position, base) });

// ---------------------------------------------------------------- reading a card

interface Card {
  readonly heads: string[];
  readonly names: (string | null)[];
  readonly rows: { label: string; cells: string[]; band: boolean; el: FakeEl }[];
  readonly also: string[];
  readonly notes: string[];
  readonly last: string;
  readonly ratingsHead: string;
  readonly ranks: string[];
  readonly text: string;
  readonly el: FakeEl;
}
function read(el: FakeEl): Card {
  const all = (s: string): FakeEl[] => el.querySelectorAll(s);
  const ths = all(".pc-table thead th");
  return {
    heads: ths.map((e) => e.textContent),
    names: ths.map((e) => e.getAttribute("aria-label")),
    rows: all(".pc-table tbody tr").map((tr) => ({ label: tr.elements[0]?.textContent ?? "", cells: tr.elements.slice(1).map((e) => e.textContent), band: tr.has("band"), el: tr })),
    also: all(".pc-also").map((e) => e.textContent),
    notes: all(".pc-note").map((e) => e.textContent),
    last: all(".pc-last")[0]?.textContent ?? "",
    ratingsHead: all("h3")[0]?.textContent ?? "",
    ranks: all(".ratings .rank").map((e) => e.textContent),
    text: el.textContent,
    el,
  };
}
const row = (c: Card, label: string): string[] | undefined => c.rows.find((r) => r.label === label)?.cells;

// ---------------------------------------------------------------- a game in the App

const G = simGame(1, "away");
type P = Matchup["home"]["pool"]["players"][number];
const man = (team: "home" | "away", position: string): P => {
  const p = G.matchup[team].pool.players.find((x) => x.position === position);
  if (p === undefined) throw new Error(`no ${team} ${position}`);
  return p;
};
const TEAM_IDS = { home: "T00", away: "T01" } as const;
const passing = { completions: 12, attempts: 19, yards: 143, touchdowns: 1, interceptions: 0, sacked: 2, sackYards: 11 };

function rig(o: { franchise?: boolean; gameType?: string; phase?: string } = {}) {
  const matchup = { ...G.matchup, gameType: o.gameType ?? "regularSeason" } as Matchup;
  const h = appHarness({ matchup, human: G.human });
  const app = h.app as unknown as Record<string, unknown>;
  const sent: ToWorker[] = [];
  const marks: { id: string }[] = [];
  const fr = { intents: new Map(), lastId: 0, asks: new Map(), season: o.franchise === true ? { play: { game: { ...TEAM_IDS }, result: null } as { game: unknown; result: unknown } } : null };
  Object.assign(app, {
    client: { send: (m: ToWorker) => void sent.push(m) },
    ranks: new Map(),
    cardSeason: null,
    cardTrail: { open: () => undefined, close: () => null },
    animator: { pause: () => undefined, resume: () => undefined, redraw: () => undefined, marks: () => marks, shown: () => null },
    render: () => undefined,
    frState: fr,
  });
  if (o.franchise === true) h.game["franchise"] = "g1";
  h.game["state"] = { phase: o.phase ?? "scrimmage" };
  const stats = (): { id: number; teamId: string }[] => sent.flatMap((m) => (m.t === "franchise" && m.req.op === "teamStats" ? [{ id: m.id as number, teamId: m.req.teamId }] : []));
  return {
    h,
    app,
    sent,
    marks,
    fr,
    stats,
    open: (p: P) => h.call("openMarkCard", p.id),
    card: (): Card => read(h.call<FakeEl[]>("markCardContent")[0] as FakeEl),
    /** The worker's box score for the events so far. */
    box: (players: Record<string, unknown>) =>
      h.call("onWorker", { t: "box", box: {}, players: { players: Object.fromEntries(Object.entries(players).map(([id, l]) => [id, { id, ...(l as object) }])) }, tag: { seed: matchup.seed, events: (h.game["events"] as unknown[]).length } }),
    /** The worker's teamStats reply to request `i` (default: the latest). */
    season: (players: Record<string, unknown>, extra: Record<string, unknown> = {}, i = stats().length - 1) => {
      const q = stats()[i] as { id: number; teamId: string };
      h.call("onWorker", { t: "franchise", id: q.id, res: { op: "teamStats", teamId: q.teamId, kept: true, from: null, players, ...extra } });
    },
  };
}

// ---------------------------------------------------------------- PC2, PC3, PC4

describe("PC2: each position's columns, and the worker's numbers under them", () => {
  it.each(Object.keys(TABLE))("%s: the game and season rows", (position) => {
    const r = rig({ franchise: true });
    const p = man("home", position);
    r.open(p);
    r.box({ [p.id]: lineFor(position, 2) });
    r.season({ [p.id]: { starts: 4, ...lineFor(position, 7) } });
    const c = r.card();
    const cols = (TABLE[position] as [string, ReturnType<typeof C>[]])[1];
    expect(c.heads).toEqual(cols.map((x) => x.head));
    expect(c.names).toEqual(cols.map((x) => x.name));
    expect(c.rows.map((x) => x.label)).toEqual(["This game", "This season"]);
    expect(row(c, "This game")).toEqual(shown(position, group(position, 2)));
    expect(row(c, "This season")).toEqual(shown(position, group(position, 7)));
    expect(c.el.querySelectorAll(".pc-table caption")[0]?.textContent).toBe("Stats");
  });

  it.each([
    ["RB", "rushing", { attempts: 0, yards: 0, touchdowns: 0, long: 0 }, 3],
    ["WR", "receiving", { targets: 2, catches: 0, yards: 0, touchdowns: 0, long: 0 }, 4],
    ["K", "kicking", { fieldGoalsMade: 0, fieldGoalAttempts: 1, long: 0, extraPointsMade: 0, extraPointAttempts: 0 }, 2],
  ] as const)("%s: LNG is a dash with nothing to be the longest of", (position, g, line, at) => {
    const r = rig();
    const p = man("home", position);
    r.open(p);
    r.box({ [p.id]: { [g]: line } });
    expect(row(r.card(), "This game")?.[at]).toBe("-");
  });

  it("a man with a line but nothing in his own group has a dash in every cell, never 0", () => {
    const r = rig();
    const p = man("home", "WR");
    r.open(p);
    r.box({ [p.id]: { rushing: { attempts: 1, yards: 14, touchdowns: 0, long: 14 } } });
    expect(row(r.card(), "This game")).toEqual(["-", "-", "-", "-", "-"]);
  });
});

describe("PC3: the other groups in words", () => {
  const also = (position: string, line: Record<string, unknown>): string[] => {
    const r = rig({ franchise: true });
    const p = man("home", position);
    r.open(p);
    r.box({ [p.id]: line });
    r.season({ [p.id]: { starts: 0, ...line } });
    return r.card().also;
  };

  it("an RB's catches, a QB's rushing touchdown and a WR's carry, in both rows", () => {
    const rb = also("RB", { receiving: { targets: 4, catches: 3, yards: 22, touchdowns: 0, long: 11 } });
    expect(rb.map((l) => l.split(":")[0])).toEqual(["Also this game", "Also this season"]);
    expect(rb[0]).toMatch(/3 catches.*22 yards/);
    expect(also("QB", { rushing: { attempts: 3, yards: 14, touchdowns: 1, long: 9 } })[0]).toBe("Also this game: 3 carries, 14 yards, 1 TD.");
    const wr = also("WR", { rushing: { attempts: 2, yards: 9, touchdowns: 2, long: 8 } });
    expect(wr[0]).toMatch(/2 carries, 9 yards, 2 TD/);
  });

  it.each([
    ["QB", { rushing: { attempts: 1, yards: 1, touchdowns: 1, long: 1 } }],
    ["QB", { receiving: { targets: 1, catches: 1, yards: 1, touchdowns: 1, long: 1 } }],
    ["QB", { receiving: { targets: 1, catches: 0, yards: 0, touchdowns: 0, long: 0 } }],
    ["RB", { passing: { completions: 1, attempts: 1, yards: 1, touchdowns: 1, interceptions: 1, sacked: 1, sackYards: 1 } }],
    ["QB", { defense: { tackles: 1, sacks: 1, interceptions: 1, forcedFumbles: 1, recoveries: 1 } }],
    ["QB", { kicking: { fieldGoalsMade: 1, fieldGoalAttempts: 1, long: 30, extraPointsMade: 1, extraPointAttempts: 1 } }],
    ["QB", { punting: { punts: 1, yards: 1, average: 1 } }],
  ] as const)("counts of 1 are singular: %s %j", (position, line) => {
    const words = also(position, line)[0] as string;
    expect(words).toMatch(/^Also this game: .*\b1 /);
    expect(words).not.toMatch(/(?<![\d,])1 (passes|carries|yards|TDs|catches|targets|interceptions|times|tackles|sacks|forced fumbles|fumble recoveries|field goals|extra points|punts)\b/);
  });

  it("no extra line with nothing outside his columns", () => {
    expect(also("QB", { passing })).toEqual([]);
  });
});

describe("PC4: an offensive lineman", () => {
  it("has no table, says why, and in a franchise counts his starts", () => {
    const r = rig({ franchise: true });
    const p = man("home", "OL");
    r.open(p);
    r.box({});
    r.season({ [p.id]: { starts: 12 } });
    const c = r.card();
    expect(c.el.querySelector("table")).toBeNull();
    expect(c.also).toContain("Blocking stats aren't kept.");
    expect(c.notes).toContain("Regular season before this game. 12 starts.");
  });
});

// ---------------------------------------------------------------- PC5, PC6, PC7

const qb = man("home", "QB");
const none = (r: ReturnType<typeof rig>, label: string): string | undefined => row(r.card(), label)?.join("|");

describe("PC5: the states", () => {
  it("no play yet, then no stat: No stats yet in both rows", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    r.season({});
    expect([none(r, "This game"), none(r, "This season")]).toEqual(["No stats yet", "No stats yet"]);
    r.h.game["events"] = [{ t: "play" }];
    r.box({});
    expect(none(r, "This game")).toBe("No stats yet");
  });

  it("replies on their way: Loading..., headings kept, the band kept, the words across all columns", () => {
    const r = rig({ franchise: true });
    r.h.game["events"] = [{ t: "play" }];
    r.open(qb);
    const c = r.card();
    expect([none(r, "This game"), none(r, "This season")]).toEqual(["Loading...", "Loading..."]);
    expect(c.heads).toHaveLength(6);
    expect(c.rows.map((x) => x.band)).toEqual([true, false]);
    expect(c.el.querySelectorAll(".pc-none").map((e) => e.getAttribute("colspan"))).toEqual(["6", "6"]);
  });

  it("a box score older than the last play is not shown", () => {
    const r = rig();
    r.h.game["events"] = [{ t: "play" }];
    r.open(qb);
    r.box({ [qb.id]: { passing } });
    r.h.game["events"] = [{ t: "play" }, { t: "play" }];
    expect(none(r, "This game")).toBe("Loading...");
  });

  it("a failed season request says so, and the game row is unaffected", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    r.h.call("onWorker", { t: "simError", franchiseId: r.stats()[0]?.id, error: { name: "Error", message: "boom", seed: null, playCount: null } });
    expect(none(r, "This season")).toBe("Couldn't load season stats.");
    expect(none(r, "This game")).toBe("No stats yet");
  });

  it("opened while a real step's play is animating, nothing from that play shows", async () => {
    const steps = G.sent.filter((m) => m.t === "step");
    let release = (): void => undefined;
    const r = rig();
    const nothing: unknown = new Proxy({}, { get: () => () => undefined });
    Object.assign(r.app, {
      game: null,
      stack: [],
      queue: Promise.resolve(),
      flights: nothing,
      screenTrail: nothing,
      say: () => undefined,
      renderTopBar: () => undefined,
      renderRail: () => undefined,
      applyMode: () => undefined,
      persist: () => undefined,
      startIntro: () => undefined,
      showPending: () => Promise.resolve(),
      wait: () => Promise.resolve(),
      idleField: () => undefined,
      animator: {
        pause: () => undefined,
        resume: () => undefined,
        redraw: () => undefined,
        idle: () => undefined,
        marks: () => [],
        shown: () => null,
        play: () => new Promise<void>((done) => (release = done)),
        replayMoment: () => Promise.resolve(),
      },
    });
    // Answer by hand until the first step that holds a play after an earlier one.
    let played = 0;
    let checked = false;
    for (const m of steps) {
      const plays = m.t === "step" ? m.events.filter((e) => e.t === "play") : [];
      r.h.call("onWorker", structuredClone(m));
      for (let i = 0; i < 20; i++) await Promise.resolve();
      if (plays.length > 0 && played > 0) {
        expect(r.app["animating"]).toBe(true);
        const g = r.app["game"] as { lastPlay: { play: { participants?: Record<string, string> } } };
        const events = (r.app["game"] as { events: { t: string; play?: unknown }[] }).events;
        const running = events.at(-1) as unknown as typeof g.lastPlay;
        const before = g.lastPlay;
        expect(before).not.toBe(running);
        const parts = (running.play as { detail?: unknown; participants?: Record<string, string> }).participants ?? {};
        const id = Object.values(parts).find((v) => typeof v === "string") ?? qb.id;
        r.h.call("openMarkCard", id);
        // Even a box score carrying this event count, which the worker has already counted.
        r.box({ [id]: { passing, rushing: { attempts: 9, yards: 99, touchdowns: 0, long: 20 } } });
        const c = r.card();
        expect(c.rows.map((x) => x.cells)).toEqual([["Shown after the play"]]);
        expect(c.also).toEqual([]);
        const ruled = r.app["game"] as { lastPlay: unknown };
        expect(ruled.lastPlay).toBe(before);
        const lines = (await import("../src/ui/ratings")).playLines(id, before as never);
        expect(c.last).toBe(`Last play ${lines.length === 0 ? "No recorded stat on this play" : lines.join("; ")}`);
        checked = true;
        release();
        break;
      }
      played += plays.length;
      for (let i = 0; i < 5 && r.app["animating"] === true; i++) {
        release();
        for (let k = 0; k < 20; k++) await Promise.resolve();
      }
    }
    expect(checked).toBe(true);
  });

  it("the season row is unchanged by a running play, but reads Loading if the reply already counts the last play", () => {
    const r = rig({ franchise: true });
    r.h.game["events"] = [{ t: "play" }];
    r.open(qb);
    r.season({ [qb.id]: { starts: 1, passing } });
    r.app["animating"] = true;
    expect(row(r.card(), "This season")?.[0]).toBe("12");
    const last = rig({ franchise: true });
    last.h.game["events"] = [{ t: "play" }];
    last.app["animating"] = true;
    last.open(qb);
    (last.fr.season as { play: { result: unknown } }).play.result = { home: 3, away: 0 };
    last.season({ [qb.id]: { starts: 1, passing } });
    expect([none(last, "This game"), none(last, "This season")]).toEqual(["Shown after the play", "Loading..."]);
    last.h.game["state"] = { phase: "final" };
    expect(row(last.card(), "This season")?.[0]).toBe("12");
  });

  it("a card left open asks for no line during a play", () => {
    const r = rig();
    r.h.game["events"] = [{ t: "play" }];
    r.app["animating"] = true;
    r.open(qb);
    expect(r.sent.filter((m) => m.t === "box")).toEqual([]);
    expect(none(r, "This game")).toBe("Shown after the play");
  });
});

describe("PC6: the band marks the row that applies, only with two rows", () => {
  it("franchise game: both rows, the band on This game", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    expect(r.card().rows.map((x) => [x.label, x.band])).toEqual([
      ["This game", true],
      ["This season", false],
    ]);
  });

  it("quick play: one row and no band", () => {
    const r = rig();
    r.open(qb);
    expect(r.card().rows.map((x) => [x.label, x.band])).toEqual([["This game", false]]);
  });
});

describe("PC7: the season captions", () => {
  const caption = (o: Parameters<typeof rig>[0], starts: number, extra: Record<string, unknown> = {}): Card => {
    const r = rig({ franchise: true, ...o });
    r.open(qb);
    r.season({ [qb.id]: { starts, passing } }, extra);
    return r.card();
  };

  it.each([
    ["a normal week", {}, 12, {}, "Regular season before this game. 12 starts."],
    ["one start", {}, 1, {}, "Regular season before this game. 1 start."],
    ["no start", {}, 0, {}, "Regular season before this game."],
    ["a playoff game", { gameType: "postseason" }, 12, {}, "Regular season. 12 starts."],
    ["a final game", { phase: "final" }, 12, {}, "Regular season. 12 starts."],
    ["from week 6, in a game", {}, 12, { from: 6 }, "Regular season since week 6, before this game. 12 starts."],
    ["from week 6, final", { phase: "final" }, 12, { from: 6 }, "Regular season since week 6. 12 starts."],
  ] as const)("%s", (_name, o, starts, extra, words) => {
    expect(caption(o, starts, extra).notes).toEqual([words]);
  });

  it("a season without kept stats has no season row, says why, and so no band", () => {
    const c = caption({}, 12, { kept: false, players: {} });
    expect(c.rows.map((x) => [x.label, x.band])).toEqual([["This game", false]]);
    expect(c.notes).toEqual(["This season started before stats were kept."]);
  });

  it.each([
    ["from the first week", null, "This season", "Also this season: 1 carry, 3 yards."],
    ["from week 6", 6, "Since week 6", "Also since week 6: 1 carry, 3 yards."],
  ] as const)("%s, the season row and what is outside its columns say so, in a game", (_name, from, label, also) => {
    const r = rig({ franchise: true });
    r.open(qb);
    r.season({ [qb.id]: { starts: 2, passing, rushing: { attempts: 1, yards: 3, touchdowns: 0, long: 3 } } }, { from });
    const c = r.card();
    expect(c.rows.map((x) => x.label)).toEqual(["This game", label]);
    expect(row(c, label)?.[0]).toBe("12");
    expect(c.also).toEqual([also]);
  });

  it("quick play has no caption", () => {
    const r = rig();
    r.open(qb);
    expect(r.card().notes).toEqual([]);
  });
});

// ---------------------------------------------------------------- PC8, PC9 (in a game)

describe("PC8: teamStats requests in a game", () => {
  it("once on opening, once per change of team while paging, again on a new opening", () => {
    const r = rig({ franchise: true });
    r.marks.push({ id: man("home", "QB").id }, { id: man("home", "RB").id }, { id: man("away", "LB").id }, { id: man("home", "WR").id });
    r.h.call("cycleMarkCard");
    expect(r.stats().map((x) => x.teamId)).toEqual(["T00"]);
    r.h.call("stepMarkCard", 1);
    expect(r.stats()).toHaveLength(1);
    r.h.call("stepMarkCard", 1);
    expect(r.stats().map((x) => x.teamId)).toEqual(["T00", "T01"]);
    r.h.call("stepMarkCard", -1);
    expect(r.stats().map((x) => x.teamId)).toEqual(["T00", "T01", "T00"]);
    r.season({ [man("home", "RB").id]: { starts: 5 } });
    r.h.call("closeMarkCard");
    r.open(man("home", "RB"));
    expect(r.stats()).toHaveLength(4);
    // The earlier opening's numbers aren't shown while the new request is out.
    expect(row(r.card(), "This season")).toEqual(["Loading..."]);
  });

  it("a late reply for the other team changes nothing", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    const other = man("away", "QB");
    r.open(other);
    r.season({ [other.id]: { starts: 2, passing } }, {}, 0);
    expect(none(r, "This season")).toBe("Loading...");
    r.season({ [other.id]: { starts: 2, passing } }, {}, 1);
    expect(row(r.card(), "This season")?.[0]).toBe("12");
  });

  it("quick play never sends it, on a mark or on the roster", () => {
    const r = rig();
    r.marks.push({ id: qb.id }, { id: man("away", "LB").id });
    r.h.call("cycleMarkCard");
    r.h.call("stepMarkCard", 1);
    r.app["openOverlay"] = () => undefined;
    r.h.call("openCard", [qb.id, man("away", "QB").id], 0);
    expect(r.sent.filter((m) => m.t === "franchise")).toEqual([]);
  });
});

describe("the card's scroll, through the App's own render", () => {
  it("a new man starts at the top by Next, M or his mark; a late reply for the same man moves nothing", () => {
    const r = rig({ franchise: true });
    (document as unknown as Record<string, unknown>)["documentElement"] = new FakeEl("html");
    const nothing = (): void => undefined;
    Object.assign(r.app, {
      // The parts of render that draw something else.
      ...Object.fromEntries(["applyMode", "renderTopBar", "renderRail", "renderStatus", "placeOverlays", "fitBoard", "fitTracker", "updatePreview", "placeCallingCard", "placeHighlights", "syncScrub", "revealHighlight"].map((k) => [k, nothing])),
      panelContent: () => [],
      bugShown: null,
      sheetShown: null,
      hlShown: null,
      stack: [{ id: "game" }],
    });
    delete r.app["render"];
    vi.stubGlobal("getComputedStyle", () => ({}));
    const box = r.h.markCard;
    const [a, b] = [man("home", "QB"), man("home", "RB")];
    r.marks.push({ id: a.id }, { id: b.id });
    const name = (): string => box.querySelector(".name")?.textContent ?? "";
    r.open(a);
    expect(name()).toBe(a.name);
    box.scrollTop = 150;
    r.season({ [a.id]: { starts: 2, passing } });
    expect(row(r.card(), "This season")?.[0]).toBe("12");
    expect(box.scrollTop).toBe(150);
    for (const [move, to] of [[() => r.h.call("stepMarkCard", 1), b], [() => r.h.call("stepMarkCard", -1), a], [() => r.h.call("cycleMarkCard"), b], [() => r.open(a), a]] as const) {
      box.scrollTop = 150;
      move();
      expect(name()).toBe(to.name);
      expect(box.scrollTop).toBe(0);
    }
    box.scrollTop = 150;
    r.h.call("closeMarkCard");
    box.scrollTop = 150;
    r.open(a);
    expect(box.scrollTop).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe("leaving the card", () => {
  beforeEach(() => void vi.stubGlobal("Node", FakeEl));
  afterEach(() => void vi.unstubAllGlobals());
  /** A card open on the quarterback, with a button on it to press (this rig's render draws nothing). */
  const opened = (): { readonly r: ReturnType<typeof rig>; readonly next: FakeEl } => {
    const r = rig();
    r.open(qb);
    const next = new FakeEl("button");
    r.h.markCard.append(next);
    return { r, next };
  };

  it("closes it for a mouse and for a tap elsewhere, never for a tap on the card (Next is rebuilt from under the finger)", () => {
    for (const [pointer, on, stays] of [["touch", "card", true], ["pen", "card", true], ["touch", "page", false], ["pen", "page", false], ["mouse", "card", false], ["mouse", "page", false]] as const) {
      const { r, next } = opened();
      const target = on === "card" ? next : new FakeEl("div");
      r.h.call("noteInput", { type: "pointerdown", pointerType: pointer });
      r.h.call("noteCardTap", { pointerType: pointer, target });
      r.h.call("leaveMarkCard");
      expect(r.app["markCard"], `${pointer} on the ${on}`).toBe(stays ? qb.id : null);
    }
  });

  it("a mouse that moves in after a tap on the card closes it by leaving", () => {
    const { r, next } = opened();
    r.h.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    r.h.call("noteCardTap", { pointerType: "touch", target: next });
    r.h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    r.h.call("leaveMarkCard");
    expect(r.app["markCard"]).toBeNull();
  });
});

describe("PC9: ranks", () => {
  const ranks = { speed: { value: 70, rank: 11, of: 32 } };
  const answer = (r: ReturnType<typeof rig>): void => void r.h.call("onWorker", { t: "ranks", playerId: qb.id, ranks });

  it("quick play asks for them and shows them, the heading naming the field", () => {
    const r = rig();
    r.open(qb);
    expect(r.card().ratingsHead).toBe("Ratings");
    expect(r.sent.filter((m) => m.t === "ranks")).toHaveLength(1);
    answer(r);
    const c = r.card();
    expect(c.ratingsHead).toBe("Ratings, rank of 32 QBs");
    expect(c.ranks).toEqual(["11th"]);
  });

  it("a franchise game asks for none and shows none, even with a rank left from a quick game", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    expect(r.sent.filter((m) => m.t === "ranks")).toEqual([]);
    answer(r);
    const c = r.card();
    expect([c.ratingsHead, c.ranks]).toEqual(["Ratings", []]);
    expect(c.text).not.toMatch(/11th|Rank/i);
  });
});

// ---------------------------------------------------------------- PC1

describe("PC1: one card", () => {
  /** An element as text: tags, attributes, styles and children. */
  const markup = (e: FakeEl): string => `<${e.tagName} ${JSON.stringify([...e.attrs])} ${JSON.stringify(e.style)}>${e.children.map((c) => (c instanceof FakeEl ? markup(c) : c.textContent)).join("")}</>`;

  it("the mark card and the quick-play roster card have the same header, table and ratings markup", () => {
    for (const position of ["QB", "OL"]) {
      const r = rig();
      const p = man("away", position);
      r.open(p);
      r.box({ [p.id]: { rushing: { attempts: 1, yards: 3, touchdowns: 0, long: 3 } } });
      r.h.call("onWorker", { t: "ranks", playerId: p.id, ranks: { speed: { value: 70, rank: 2, of: 160 } } });
      const mark = r.card().el.elements.filter((e) => !e.has("pc-last") && !e.has("hint"));
      const roster = (r.h.call<FakeEl[]>("cardBody", p.id)[0] as FakeEl).elements;
      expect(roster.map(markup)).toEqual(mark.map(markup));
    }
  });
});

// ---------------------------------------------------------------- PC8, PC9, PC2 on the franchise roster

describe("the franchise roster card, over a real franchise worker", () => {
  const sent: ToWorker[] = [];
  let r: Rig;
  beforeAll(async () => {
    const prep = prepare();
    const w = worker(prep, drafted(prep, 4711));
    w.want({ op: "simTo", week: 4 }, "sim");
    r = new Rig(prep);
    const client = r.hh.app["client" as never] as unknown as { send: (m: ToWorker) => void };
    const send = client.send;
    client.send = (m) => {
      sent.push(m);
      send(m);
    };
    await r.load(structuredClone(w.state));
  });

  it("a new man's card starts at its top; the same man's stays where it was scrolled to", async () => {
    r.hh.call("openRoster", ME);
    await r.settle();
    await r.key("Enter");
    const app = r.hh.app as unknown as Record<string, unknown> & { root: { menu: { scrollTop: number } } };
    const menu = app.root.menu;
    // The rig draws nothing by itself: the real renderMenu, without the art.
    const quiet = app["render"];
    Object.assign(app, { render: () => r.hh.call("renderMenu"), drawMenuArt: () => undefined, drawMenuField: () => undefined, menuShown: null, menuEnter: null, menuHeld: null });
    vi.stubGlobal("getComputedStyle", () => ({}));
    r.hh.call("render");
    // It measures the page, which has no size here.
    app["revealHighlight"] = () => undefined;
    menu.scrollTop = 120;
    r.hh.call("render");
    expect(menu.scrollTop).toBe(120);
    await r.key("ArrowRight");
    expect(menu.scrollTop).toBe(0);
    menu.scrollTop = 120;
    await r.key("ArrowLeft");
    expect(menu.scrollTop).toBe(0);
    app["render"] = quiet;
    delete app["revealHighlight"];
    vi.unstubAllGlobals();
    await r.key("Escape");
    await r.key("Escape");
  });

  const asks = (): number => sent.filter((m) => m.t === "franchise" && m.req.op === "teamStats").length;

  it("shows the reply's numbers for every position, asks once per roster and never for a card, never asks for ranks (PC2, PC6, PC8, PC9)", async () => {
    const start = asks();
    r.hh.call("openRoster", ME);
    await r.settle();
    expect(asks()).toBe(start + 1);
    const seen = new Set<string>();
    for (let unit = 0; unit < 3; unit++) {
      const before = asks();
      await r.key("Enter");
      expect(r.top.id).toBe("fCard");
      expect(asks()).toBe(before);
      const reply = r.replies.filter((x) => x.op === "teamStats").at(-1) as unknown as { players: Record<string, Record<string, Record<string, number>> & { starts: number }> };
      const players = r.top["players"] as { id: string; position: string }[];
      for (let i = 0; i < players.length; i++) {
        const p = players[i] as { id: string; position: string };
        const c = read(r.frame().querySelectorAll(".franchise-card")[0] as unknown as FakeEl);
        seen.add(p.position);
        const line = reply.players[p.id];
        expect(c.ranks).toEqual([]);
        expect(c.ratingsHead).toBe("Ratings");
        expect(c.rows.some((x) => x.band)).toBe(false);
        if (p.position !== "OL") {
          const [g, cols] = TABLE[p.position] as [string, ReturnType<typeof C>[]];
          expect(c.heads).toEqual(cols.map((x) => x.head));
          expect(c.rows.map((x) => x.label)).toEqual(["This season"]);
          const stats = line?.[g];
          if (stats !== undefined)
            cols.forEach((col, k) => {
              const v = stats[col.field];
              if (v !== undefined && col.field !== "long") expect(row(c, "This season")?.[k], `${p.position} ${col.head}`).toBe(col.field === "average" ? v.toFixed(1) : v.toLocaleString("en-US"));
            });
        }
        const starts = line?.starts ?? 0;
        expect(c.notes).toContain(`Regular season.${starts === 0 ? "" : starts === 1 ? " 1 start." : ` ${starts} starts.`}`);
        if (i + 1 < players.length) await r.key("ArrowRight");
      }
      // The card reads the roster's reply: opening it and paging ask nothing more.
      expect(asks()).toBe(before);
      await r.key("Escape");
      if (unit < 2) {
        const tab = r.rows().find((x) => x.action === "fUnit");
        if (tab === undefined) throw new Error(`no fUnit row: ${r.rows().map((x) => x.action).join()}`);
        await r.key(tab.key);
      }
    }
    expect([...seen].sort()).toEqual([...POSITIONS].sort());
    expect(sent.filter((m) => m.t === "ranks")).toEqual([]);
  });
});

// ---------------------------------------------------------------- PC10

describe("PC10: the portrait's pixels", () => {
  /** Rows 0 to 9 and the 10 middle columns of his front view, as the spec counts them. */
  const crop = (build: "mid" | "slim" | "big"): string[] => {
    const [from, to] = build === "big" ? [3, 12] : [2, 11];
    return PLAYER_GRIDS[build].S.set.slice(0, 10).map((l) => l.slice(from, to + 1));
  };
  const BUILD = { QB: "mid", WR: "slim", OL: "big" } as const;

  function check(el: FakeEl, position: keyof typeof BUILD, ink: FigureInk, ratio: number): void {
    const canvas = el.querySelectorAll(".pc-face")[0] as unknown as FakeEl & { width: number; height: number };
    const k = Math.floor((60 * ratio) / 10);
    expect([canvas.width, canvas.height]).toEqual([10 * k, 10 * k]);
    // Drawn so that one canvas pixel is one device pixel.
    expect([canvas.style["width"], canvas.style["height"]]).toEqual([`${(10 * k) / ratio}px`, `${(10 * k) / ratio}px`]);
    const palette = resolvePalette(ink);
    const grid = crop(BUILD[position]);
    const want = new Uint8ClampedArray(10 * k * 10 * k * 4);
    for (let y = 0; y < 10 * k; y++)
      for (let x = 0; x < 10 * k; x++) {
        const color = palette[(grid[Math.floor(y / k)] as string)[Math.floor(x / k)] as string];
        if (color !== null && color !== undefined) want.set(rgbaOf(color), (y * 10 * k + x) * 4);
      }
    expect(Buffer.from(painted.get(canvas)?.data ?? []).equals(Buffer.from(want)), `${position} at ${ratio}`).toBe(true);
    const tile = el.querySelectorAll(".pc-tile")[0] as unknown as FakeEl;
    expect(tile.getAttribute("aria-hidden")).toBe("true");
  }

  const pairs = [...Array(8).keys()].flatMap((a) => [...Array(8).keys()].map((h) => [a, h] as const));
  const road = pairs.find(([a, h]) => clashes(a, h)) as readonly [number, number];
  const ringed = pairs.find(([a, h]) => JSON.stringify(fieldInk(a, h)) !== JSON.stringify(matchupInk(a, h))) as readonly [number, number];
  const plain = pairs.find(([a, h]) => !clashes(a, h) && JSON.stringify(fieldInk(a, h)) === JSON.stringify(matchupInk(a, h))) as readonly [number, number];

  it.each([
    ["plain", plain],
    ["road", road],
    ["clash", ringed],
  ] as const)("in a game, %s kits: the field figure's colors, three builds, ratios 1 to 3", (_name, [a, h]) => {
    setTeamColors({ [G.matchup.away.nickname]: a, [G.matchup.home.nickname]: h });
    // The ink the field draws with: O has the ball.
    const scene = teamScene(G.matchup, "home", {} as FieldScene).ink as unknown as { O: FigureInk; X: FigureInk };
    for (const ratio of [1, 1.5, 2, 3]) {
      (window as { devicePixelRatio: number }).devicePixelRatio = ratio;
      for (const position of Object.keys(BUILD) as (keyof typeof BUILD)[])
        for (const side of ["home", "away"] as const) {
          const r = rig();
          r.open(man(side, position));
          check(r.card().el, position, side === "home" ? scene.O : scene.X, ratio);
        }
    }
  });

  it("on the franchise roster: the team's own ink", async () => {
    const prep = prepare();
    const r = new Rig(prep);
    await r.load(drafted(prep, 4712));
    r.hh.call("openRoster", ME);
    await r.settle();
    await r.key("Enter");
    const p = (r.top["players"] as { position: string }[])[0] as { position: keyof typeof BUILD };
    expect(p.position).toBe("QB");
    const inks = [...Array(8).keys()].map((i) => teamInk(i));
    const card = r.frame().querySelectorAll(".franchise-card")[0] as unknown as FakeEl;
    const head = card.querySelectorAll(".team-band")[0] as unknown as FakeEl;
    const own = inks.find((i) => i.fill === head.style["--team-fill"]) as FigureInk;
    check(card, "QB", own, 1);
  });
});

// ---------------------------------------------------------------- PC15, PC16

describe("PC15: the band's colors", () => {
  const lum = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  it("the band's text is at least 4.5:1 on all eight fills and road white", () => {
    const fills = new Set<string>();
    for (let a = 0; a < 8; a++)
      for (let h = 0; h < 8; h++) {
        setTeamColors({ [G.matchup.away.nickname]: a, [G.matchup.home.nickname]: h });
        for (const side of ["home", "away"] as const) {
          const r = rig({ franchise: true });
          r.open(man(side, "QB"));
          const band = r.card().rows[0]?.el as FakeEl;
          const fill = band.style["--team-fill"] as string;
          fills.add(fill);
          expect(ratio(fill, band.style["color"] as string), `${fill} ${a} ${h}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    expect(fills.size).toBe(9);
  });

  it("the card's rules use no gold, select color, gradient or literal color", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.(pc-[a-z]+|ratings|card-head|band)\b/.test(m[1] as string));
    expect(rules.length).toBeGreaterThan(20);
    for (const [, sel, body] of rules) expect(body, sel?.trim()).not.toMatch(/gradient|--gold|--select|#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe("PC16: what a screen reader gets", () => {
  it("the rows keep their full names and roles; the portrait is hidden", () => {
    const r = rig({ franchise: true });
    r.open(qb);
    const c = r.card();
    expect(c.rows.map((x) => [x.label, x.el.elements[0]?.getAttribute("role"), x.el.elements[0]?.getAttribute("scope")])).toEqual([
      ["This game", "rowheader", "row"],
      ["This season", "rowheader", "row"],
    ]);
    expect(c.el.querySelectorAll(".pc-tile")[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(c.el.querySelectorAll(".pc-face")[0]?.textContent).toBe("");
    expect(c.el.getAttribute("role")).toBe("dialog");
    expect(c.el.getAttribute("aria-live")).toBe("polite");
    expect(c.el.getAttribute("aria-label")).toBe(`${qb.name}, #${qb.number}, QB`);
  });

  it("no fit step takes the column headings or the word This out of the accessibility tree", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.pc-(this|table|stats|row|span)\b|\.pc-stats\S* thead/.test(m[1] as string));
    for (const [, sel, body] of rules) expect(body, sel?.trim()).not.toMatch(/display:\s*none|visibility:\s*hidden/);
  });
});

// ---------------------------------------------------------------- PC14: a reply under an open card

describe("PC14: a late reply rebuilds the card without dropping focus", () => {
  /** The App's own render, with everything around the card stubbed out. */
  function live(franchise: boolean, phone: boolean) {
    const r = rig({ franchise });
    const doc = document as unknown as { activeElement: FakeEl | null; documentElement: FakeEl };
    doc.documentElement = new FakeEl("html");
    // The table fit measures; in node nothing has a size.
    vi.stubGlobal("getComputedStyle", () => ({ paddingLeft: "0", paddingRight: "0" }));
    delete r.app["render"];
    vi.stubGlobal("getComputedStyle", () => ({}));
    const off = "clearStaleLive applyMode renderTopBar captureHighlight sheetMotion placeOverlays stageEnter fitPhoneTables fitDesktopFaceoffs fitSplitRows fitSheetRows fitBoard fitCommands fitPhone placePhoneField updatePreview syncScrub placeCallingCard fitTracker placeHighlights keepFrameScroll revealHighlight keepFrameFocus renderRail renderStatus";
    for (const name of off.split(" ")) r.app[name] = () => undefined;
    Object.assign(r.app, { panelContent: () => [], scrubFocus: () => null, wpFocused: () => false, frameScroll: () => null, fitCallCard: () => false, phone: () => phone });
    r.open(qb);
    const inCard = (): FakeEl[] => (r.h.markCard as FakeEl).all();
    return { r, doc, inCard };
  }
  afterEach(() => {
    (document as unknown as { activeElement: null }).activeElement = null;
    vi.unstubAllGlobals();
  });

  const replies = {
    ranks: (r: ReturnType<typeof rig>) => void r.h.call("onWorker", { t: "ranks", playerId: qb.id, ranks: { speed: { value: 70, rank: 11, of: 32 } } }),
    box: (r: ReturnType<typeof rig>) => r.box({ [qb.id]: { passing } }),
    teamStats: (r: ReturnType<typeof rig>) => r.season({ [qb.id]: { starts: 2, passing } }),
  };

  it.each([
    ["ranks", false, "11th"],
    ["box", false, "143"],
    ["box", true, "143"],
    ["teamStats", true, "Regular season before this game. 2 starts."],
  ] as const)("%s reply (franchise %s): focus stays on the dialog, or on the same footer button", (kind, franchise, arrives) => {
    for (const phone of [false, true]) {
      const { r, doc, inCard } = live(franchise, phone);
      const target = (): FakeEl => (phone ? inCard().filter((e) => e.has("bar-btn"))[1] : inCard().find((e) => e.has("mark-card"))) as FakeEl;
      const old = target();
      doc.activeElement = old;
      replies[kind](r);
      const now = target();
      expect(r.h.markCard.textContent).toContain(arrives);
      expect(now).not.toBe(old);
      expect(now.focused, `${kind}, phone ${phone}`).toBe(true);
    }
  });

  it("a reply never pulls focus in from outside the card", () => {
    const { r, doc, inCard } = live(false, false);
    doc.activeElement = r.h.panel;
    for (const e of inCard()) e.focused = false;
    replies.box(r);
    expect(inCard().filter((e) => e.focused)).toEqual([]);
  });
});
