// The draft room, slice 2 (docs/specs/m4-franchise-screens.md F5, F5b, F5c, F5d, F6, F9): the pure
// words and orders in draftRoom.ts, the screen models' caps, and the App driven through a whole draft
// against a real FranchiseSession (the worker's side, in Node), by hand and by auto-draft.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { sortAvailable } from "@clipboard-football/sim";
import type { AvailablePlayer, DraftView, Position, TeamSummary } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import * as S from "../src/ui/screens";
import { parseMotion } from "../src/ui/templates";
import { DASHBOARD } from "../src/ui/tokens";
import { FakeEl, MOTION, TEMPLATES, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const WEIGHTS = TEMPLATES.overallWeights as Readonly<Record<string, Readonly<Record<string, number>>>>;

/** A worker session answered in Node, for the pure checks. */
function session(): { ask: (req: FranchiseRequest) => FranchiseReply } {
  let last: FromWorker | null = null;
  const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
  return {
    ask: (req) => {
      fs.handle(req);
      const m = last as FromWorker | null;
      if (m === null || m.t !== "franchise") throw new Error(`${req.op}: no reply`);
      return m.res;
    },
  };
}

function draftOf(r: FranchiseReply): DraftView {
  if (r.op !== "draft") throw new Error(`expected draft, got ${JSON.stringify(r).slice(0, 200)}`);
  return r.view;
}

let opening: DraftView;
let midway: DraftView;

beforeAll(() => {
  const w = session();
  const teams = w.ask({ op: "teams", seed: 2026 });
  if (teams.op !== "teams") throw new Error("teams");
  w.ask({ op: "create", seed: 2026, userTeam: (teams.teams[5] as { id: string }).id, draftSlot: 6, standouts: false, closeCalls: false });
  opening = draftOf(w.ask({ op: "runDraft", through: "nextUserPick" }));
  w.ask({ op: "setAutoDraft", on: true });
  midway = draftOf(w.ask({ op: "runDraft", through: "end", maxPicks: 32 * 20 }));
});

describe("F5 board: the app's sorts mirror the sim's sortAvailable", () => {
  it("for overall, every base rating and every skill on a seeded board, all tabs", () => {
    const keys = ["overall", ...D.BASE, ...new Set(D.DRAFT_POSITIONS.flatMap((p) => D.positionSkills(p, WEIGHTS)))];
    for (const v of [opening, midway])
      for (const k of keys) {
        expect(D.sortBoard(v.available, k).map((p) => p.id), k).toEqual(sortAvailable(v.available, k).map((p) => p.id));
        for (const tab of D.DRAFT_POSITIONS) expect(D.boardRows(v, tab, k).map((p) => p.id)).toEqual(sortAvailable(v.available.filter((p) => p.position === tab), k).map((p) => p.id));
      }
    // By Overall the board is the worker's order as sent.
    // Revision 3: All is the worker's order with kickers and punters left out.
    expect(D.boardRows(opening, "All", "overall").map((p) => p.id)).toEqual(opening.available.filter((p) => p.position !== "K" && p.position !== "P").map((p) => p.id));
  });

  it("columns: base ratings on All and Targets; a position's skills by weight first, base after, the sorted column kept", () => {
    expect(D.ratingColumns("All", WEIGHTS, 5, "overall")).toEqual(["speed", "strength", "agility", "awareness"]);
    expect(D.ratingColumns("WR", WEIGHTS, 7, "overall")).toEqual(["hands", "routeRunning", "speed", "strength", "agility", "awareness"]);
    expect(D.ratingColumns("QB", WEIGHTS, 4, "overall")).toEqual(["accuracy", "throwPower", "speed", "strength"]);
    expect(D.ratingColumns("QB", WEIGHTS, 4, "awareness")).toEqual(["accuracy", "throwPower", "speed", "awareness"]);
    expect(D.sortKeys(["accuracy", "throwPower", "speed", "strength"])).toEqual(["overall", "accuracy", "throwPower", "speed", "strength", "agility", "awareness"]);
  });

  it("the Targets tab lists exactly user.targetsAvailable", () => {
    const ids = midway.available.slice(3, 6).map((p) => p.id);
    const v = { ...midway, user: { ...midway.user, targetsAvailable: ids } } as DraftView;
    expect(D.boardRows(v, "Targets", "overall").map((p) => p.id).sort()).toEqual([...ids].sort());
  });
});

describe("F5 words", () => {
  const p = (o: Partial<AvailablePlayer>): AvailablePlayer => ({ id: "P1", name: "Jalen Smith", position: "TE", overall: 80, ratings: { speed: 1, strength: 2, agility: 3, awareness: 4 }, skills: {}, positionRank: 1, legal: true, blockedBy: null, use: "starter", depthRank: 1, ...o }) as AvailablePlayer;

  it("FR6: Enter drafts starters and depth at once, asks twice for an extra, never drafts an off row", () => {
    expect(D.enterAction(p({ use: "starter" }), null)).toEqual({ t: "pick" });
    expect(D.enterAction(p({ use: "depth" }), null)).toEqual({ t: "pick" });
    expect(D.enterAction(p({ use: "extra" }), null)).toEqual({ t: "guard" });
    expect(D.enterAction(p({ use: "extra" }), "P2")).toEqual({ t: "guard" });
    expect(D.enterAction(p({ use: "extra" }), "P1")).toEqual({ t: "pick" });
    expect(D.enterAction(p({ legal: false, blockedBy: "positionMax" }), "P1")).toEqual({ t: "off", text: "You have the most tight ends a roster can carry." });
    expect(D.extraGuard({ position: "TE", count: 4, target: 4 })).toBe("You have 4 of 4 tight ends. Enter again to draft a 5th.");
  });

  it("C8: the Use column and the sentence for every rule", () => {
    expect(D.useText(p({ use: "depth" }))).toBe("Depth");
    expect(["positionMax", "minimumsReachable", "poolCoversMinimums", "completionExists"].map((r) => D.useText(p({ legal: false, blockedBy: r as never })))).toEqual(["Full", "Need elsewhere", "Held back", "Held back"]);
    expect(D.blockedSentence("poolCoversMinimums", "K")).toBe("The league needs the kickers left to fill its starting spots.");
    expect(D.blockedSentence("minimumsReachable", "K")).toBe("Every pick you have left must fill an open starting spot.");
  });

  it("the preview's words come from AutoPickReason only", () => {
    const base = { position: "CB", name: "Tony Reyes", overall: 84 } as never;
    expect(D.autoPickLine({ ...(base as object), reason: "needStarter" } as never)).toBe("Auto-pick would take CB T. Reyes, 84: fills an open starting spot.");
    expect(D.autoPickLine({ ...(base as object), reason: "target" } as never)).toBe("Auto-pick would take CB T. Reyes, 84: your target.");
    expect(D.autoPickLine(null)).toBe("Auto-pick isn't available.");
    expect(D.draftedLine({ position: "WR", name: "Jalen Smith", overall: 84, overallPick: 71 })).toBe("You drafted WR J. Smith, 84, with pick 71.");
  });

  it("the digest is built from the pick log since the user's last pick", () => {
    const nick = (id: string): string => `N${id}`;
    expect(D.digestLine(opening, nick)).toBe("The draft is open. 5 picks were made before yours.");
    const since = D.lastUserPick(midway);
    expect(since).toBeGreaterThan(0);
    const gone = midway.picks.length - since;
    expect(D.digestLine(midway, nick)).toMatch(new RegExp(`^Since your last pick: ${gone} picks\\. No targets taken\\.`));
    const taken = midway.picks.slice(since).filter((e) => e.teamId !== midway.userTeam).slice(0, 4);
    const v = { ...midway, user: { ...midway.user, targets: taken.map((e) => e.playerId) } } as DraftView;
    const first = taken[0];
    if (first === undefined) throw new Error("no picks");
    expect(D.digestLine(v, nick)).toContain(`Targets taken: ${first.position} ${D.shortName(first.name)} (N${first.teamId})`);
    expect(D.digestLine(v, nick)).toContain("and 1 more.");
    const must = { ...midway, user: { ...midway.user, everyPickMustFill: true, mustFill: [{ position: "K", count: 1 }, { position: "P", count: 1 }, { position: "OL", count: 2 }] } } as DraftView;
    expect(D.digestLine(must, nick)).toMatch(/ Every pick left must fill a starting spot: K, P, OL 2\.$/);
  });

  it("the bug: round, pick, team on the clock, the next pick", () => {
    const b = D.bugText(opening);
    expect(b).toMatchObject({ round: "1", pick: "6", of: "of 1,696", team: opening.onClockTeam, you: true });
    const n = opening.userNextPick;
    if (n === null) throw new Error("no next pick");
    expect(b.next).toBe(`NEXT: PICK ${n.overallPick}, RD ${n.round}`);
    expect(b.nextSmall).toBe(`${n.picksAway} picks away`);
    const e = opening.picks[2];
    if (e === undefined) throw new Error("no pick");
    expect(D.bugText(opening, e)).toMatchObject({ pick: "3", team: e.teamId, next: "YOUR PICK: 6", nextSmall: "3 away" });
  });

  it("the slot strip: target cells in depth order, starting cells under min, extras after", () => {
    const s = { players: [{ overall: 88 }, { overall: 74 }, { overall: 70 }, { overall: 60 }], min: 1, target: 3 } as never;
    expect(D.slotStrip(s)).toEqual({ cells: [{ overall: 88, starting: true }, { overall: 74, starting: false }, { overall: 70, starting: false }], extra: [60] });
    const open = { players: [], min: 2, target: 3 } as never;
    expect(D.slotStrip(open).cells).toEqual([{ overall: null, starting: true }, { overall: null, starting: true }, { overall: null, starting: false }]);
    expect(D.trackerRowName({ position: "WR", count: 0, target: 6, neededToStart: 4 })).toBe("Wide receiver, 0 of 6, 4 starting spots open.");
  });

  it("Lines up in: the team select spec's rule over the personnel data", () => {
    const personnel = { offense: { a: { WR: 3 }, b: { WR: 2 }, c: { WR: 3 }, d: { WR: 4 }, e: { WR: 0 } }, packages: { x: { CB: 2 }, y: { CB: 3 } } };
    expect(D.linesUpIn("WR", 4, personnel)).toBe("Lines up in 1 of 5 formations.");
    expect(D.linesUpIn("WR", 1, personnel)).toBe("Lines up in 4 of 5 formations.");
    expect(D.linesUpIn("CB", 3, personnel)).toBe("Lines up in 1 of 2 packages.");
    expect(D.linesUpIn("K", 1, personnel)).toBeNull();
  });

  it("Decision 4: the reveal pace at 1x, 2x, Skip and with reduced motion", () => {
    const m = MOTION.draft;
    expect(m).toMatchObject({ revealMs: 200, revealMaxMs: 6000 });
    // Version 8 added the required draft block (version 9 the trade block, 10 the speed steps); parseMotion refuses it missing, not a number, 0 or less, or revealMs above revealMaxMs.
    const raw = JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/ui/motion.json"), "utf8")) as Record<string, unknown>;
    expect(raw["version"]).toBe(10);
    const withDraft = (d: unknown): unknown => ({ ...raw, draft: d });
    const without = { ...raw };
    delete without["draft"];
    expect(() => parseMotion(without)).toThrow(/draft must be an object/);
    for (const bad of [{ revealMs: "200", revealMaxMs: 6000 }, { revealMs: 0, revealMaxMs: 6000 }, { revealMs: 200, revealMaxMs: -1 }]) expect(() => parseMotion(withDraft(bad))).toThrow(/draft\.reveal/);
    expect(() => parseMotion(withDraft({ revealMs: 7000, revealMaxMs: 6000 }))).toThrow(/revealMs is above/);
    expect(() => parseMotion({ ...raw, version: 8 })).toThrow(/needs version 10/);
    expect(D.revealStep(12, "1x", false, m)).toBe(200);
    expect(D.revealStep(60, "1x", false, m) * 60).toBeLessThanOrEqual(6000);
    expect(D.revealStep(60, "2x", false, m) * 60).toBeLessThanOrEqual(3000);
    expect(D.revealStep(12, "2x", false, m)).toBe(100);
    expect(D.revealStep(12, "skip", false, m)).toBe(0);
    expect(D.revealStep(12, "1x", true, m)).toBe(0);
  });

  it("the layout's fit steps: three columns at 1280 x 720, no detail at 125% text there, one column at 150%", () => {
    expect(D.draftLayout(1280, 720, 100, DASHBOARD)).toMatchObject({ columns: 3, board: 584, ticker: true, compactTracker: true });
    // The ticker is on at 720 and off at 700 (measured at the art-director gate).
    expect(D.draftLayout(1280, 700, 100, DASHBOARD).ticker).toBe(false);
    expect(D.draftLayout(1440, 900, 100, DASHBOARD).compactTracker).toBe(false);
    expect(D.draftLayout(1280, 720, 125, DASHBOARD).columns).toBe(2);
    expect(D.draftLayout(1440, 900, 125, DASHBOARD).columns).toBe(3);
    expect(D.draftLayout(1280, 720, 150, DASHBOARD).columns).toBe(1);
    expect(D.draftLayout(900, 720, 100, DASHBOARD).columns).toBe(1);
  });
});

describe("F6 and F5d: ranks, recap, compare", () => {
  it("the app's shared-rank rule gives the core's ranks on the five team averages", () => {
    for (const v of [opening, midway])
      for (const k of ["offense", "defense", "specialTeams", "team", "roster"] as const) expect(D.sharedRanks(v.summaries.map((s) => s.averages[k])), k).toEqual(v.summaries.map((s) => s.ranks[k]));
    expect(D.sharedRanks([80, 81, 81, null, 79])).toEqual([3, 1, 1, null, 4]);
  });

  it("recap rows: starters are the first min in depth order, depth the rest; strongest and thinnest by rank", () => {
    const rows = D.recapRows(midway.userTeam, midway.summaries);
    const mine = midway.summaries.find((s) => s.teamId === midway.userTeam) as TeamSummary;
    for (const r of rows) {
      const s = mine.positions[r.position];
      expect(r.starters).toEqual(s.players.slice(0, s.min).map((x) => x.overall));
      expect(r.depth).toEqual(s.players.slice(s.min).map((x) => x.overall));
      expect(r.average).toBe(s.startersAverage);
    }
    const fake = [{ position: "QB", rank: 3 }, { position: "WR", rank: 22 }, { position: "OL", rank: 22 }, { position: "K", rank: 3 }] as D.RecapRow[];
    expect(D.strongestThinnest(fake, 32)).toBe("Strongest: QB, 3rd of 32.   Thinnest: WR, 22nd of 32.");
  });

  it("compare order: an average descending, ties in league order, missing last; or by name", () => {
    const teams = midway.summaries.map((s, i) => ({ id: s.teamId, place: "P", nickname: `Z${31 - i}`, conference: "c", division: "d" }));
    const order = D.compareOrder(midway.summaries, teams, "team");
    for (let i = 1; i < order.length; i++) expect((order[i - 1]?.averages.team ?? -1) >= (order[i]?.averages.team ?? -1)).toBe(true);
    expect(D.compareOrder(midway.summaries, teams, "name")[0]?.teamId).toBe(midway.summaries[31]?.teamId);
    expect(D.higher(86.5, 87)).toBe("b");
    expect(D.higher(87, 87)).toBe("level");
  });

  it("F9 depth words and skills text", () => {
    expect([0, 1, 2, 3, 4].map((i) => D.depthLabel(i, 4))).toEqual(["Starter", "Starter", "Starter", "Starter", "5th"]);
    expect(D.depthLabel(1, 1)).toBe("2nd");
    expect(D.skillsText({ position: "QB", skills: { throwPower: 86, accuracy: 91 } }, WEIGHTS)).toBe("Accuracy 91, Throw power 86");
  });
});

describe("FR1 (slice 2): the draft screens' choice and decision caps", () => {
  const models: S.ScreenModel[] = [
    S.draftRoomScreen({ empty: false, preview: true }),
    S.draftRoomScreen({ empty: true, emptyReason: "no quarterbacks left", preview: false }),
    S.draftRoomScreen({ empty: false, preview: true, busy: true }),
    S.draftFeedScreen({ paused: false, auto: false }),
    S.draftFeedScreen({ paused: true, auto: true }),
    S.draftMenuScreen({ picksLeft: 41, seed: 2026, canAuto: true }),
    S.draftMenuScreen({ picksLeft: 0, seed: 2026, canAuto: false }),
    S.autoDraftConfirmScreen({ picksLeft: 41, instant: false }),
    S.autoDraftConfirmScreen({ picksLeft: 41, instant: true }),
    S.draftLogScreen({ mine: false }),
    S.compareTeamsScreen({ sort: "Team average" }),
    S.draftRecapScreen(),
    S.franchiseRosterScreen({ team: "Herons", unit: "Offense", empty: false }),
    S.franchiseRosterScreen({ team: "Herons", unit: "Offense", empty: true }),
    S.franchiseCardScreen({ hasPrev: false, hasNext: true }),
  ];
  const DECISIONS = new Set(["draftPick", "draftTarget", "draftAuto", "draftAutoGo"]);
  it.each(models.map((m, i) => [`${m.id} ${i}`, m] as const))("%s", (_id, m) => {
    expect(m.rows.length).toBeLessThanOrEqual(7);
    expect(new Set(m.rows.map((r) => r.key)).size).toBe(m.rows.length);
    expect(m.rows.filter((r) => DECISIONS.has(r.action)).length).toBeLessThanOrEqual(5);
    for (const r of m.rows) if (!r.on) expect(r.reason, `${m.id} ${r.label}`).toBeTruthy();
  });

  it("the screen table's rows: F5 7 (3 decisions), F5b 3, F5c 5, F5c2 2, F5c3 2, F5d 3, F6 4 from slice 3, F9 3", () => {
    const room = S.draftRoomScreen({ empty: false, preview: true });
    expect(room.rows.map((r) => r.label)).toEqual(["Draft", "Target", "Auto-pick", "Position", "Sort", "Compare teams", "Menu"]);
    expect(room.rows.filter((r) => DECISIONS.has(r.action))).toHaveLength(3);
    expect(S.draftFeedScreen({ paused: false, auto: false }).rows.map((r) => r.label)).toEqual(["Skip to my pick", "Pause", "Menu"]);
    // Revision 3: one form only, auto-draft has no beat (FR26).
    expect(S.draftFeedScreen({ paused: true, auto: true }).rows.map((r) => r.label)).toEqual(["Skip to my pick", "Resume", "Menu"]);
    expect(S.draftMenuScreen({ picksLeft: 41, seed: 1, canAuto: true }).rows.map((r) => r.label)).toEqual(["Resume", "Auto-draft the rest", "Draft log", "Settings", "Save and exit to main menu"]);
    expect(S.draftMenuScreen({ picksLeft: 41, seed: 1, canAuto: true }).rows[1]?.note).toBe("your 41 picks left are made for you");
    expect(S.autoDraftConfirmScreen({ picksLeft: 41, instant: false }).title).toBe("Auto-draft your 41 remaining picks?");
    // F6 from slice 3 (spec Build order): Start the season, Roster, League, Esc Franchise menu; no decision.
    expect(S.draftRecapScreen().rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Start the season", "2 Roster", "3 League", "Esc Franchise menu"]);
    expect(S.franchiseCardScreen({ hasPrev: true, hasNext: true }).rows.map((r) => r.action)).not.toContain("ratingDetail");
  });
});

// ---------------------------------------------------------------- the App through a whole draft

installFakeDom();

/** The App with a real FranchiseSession behind its client: requests queue and `pump` answers them in order, as the worker does. */
function roomApp(o: { reduced?: boolean } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: o.reduced === false ? { reducedMotion: "off" } : {} });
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
    reducedQuery: { matches: o.reduced !== false },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 10_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const room = (): Record<string, unknown> & { view: DraftView } => (hh.app as unknown as { fr: { room: Record<string, unknown> & { view: DraftView } } }).fr.room;
  const top = (): { id: string } & Record<string, unknown> => (hh.app["stack"] as ({ id: string } & Record<string, unknown>)[]).at(-1) as { id: string } & Record<string, unknown>;
  /** One queued request answered (the worker is a step behind the keys). */
  const pumpOne = (): void => {
    const q = queue.shift();
    if (q !== undefined) fs.handle(structuredClone(q.req), q.id);
  };
  /** A key; `hold` leaves its requests unanswered, as when the next key comes before the worker replies. */
  const key = (k: string, extra: Partial<KeyboardEvent> = {}, hold = false): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined, ...extra });
    if (!hold) pump();
  };
  const reqs = (op: string): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise" && m.req.op === op).map((m) => m.req);
  return { hh, app: hh.app, pump, pumpOne, room, top, key, sent, reqs, fs };
}

/** Builds a franchise in the App: Start the draft from F3 with seed 2026 and slot 6, then the room opens. */
function startDraft(a: ReturnType<typeof roomApp>): void {
  const fr = (a.app as unknown as { fr: Record<string, unknown> }).fr;
  fr["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
}

describe("F5 in the App: a draft by hand, then auto-draft to the recap", () => {
  afterEach(() => vi.useRealTimers());

  it("Start the draft lands in the draft room; the AI picks before yours are applied and the board goes live with the digest and the preview", () => {
    const a = roomApp();
    startDraft(a);
    expect(a.top().id).toBe("draft");
    const r = a.room();
    expect(r.view.userOnClock).toBe(true);
    expect(r.view.picks).toHaveLength(5);
    expect(a.reqs("runDraft")).toEqual([{ op: "runDraft", through: "nextUserPick" }]);
    expect(r["digest"]).toMatch(/^The draft is open\. 5 picks were made before yours\./);
    const status = a.hh.call<string>("roomStatus");
    expect(status).toMatch(/^Auto-pick would take /);
    // Saved after the batch (F5), in memory with storage off.
    expect(a.reqs("save").length).toBeGreaterThanOrEqual(2);
    expect(((a.app as unknown as { fr: { record: { save: { draft: { picks: unknown[] } } } } }).fr.record.save.draft.picks).length).toBe(5);
    // The model: 7 rows, Enter drafts.
    expect(a.hh.call<S.ScreenModel>("screenModel").rows.map((x) => x.key)).toEqual(["Enter", "T", "A", "Left", "S", "C", "Esc"]);
  });

  it("Enter drafts the highlighted player in one press; the next live pick comes after the AI picks; the highlight returns to the first row", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    const first = D.boardRows(r.view, "All", "overall")[0] as AvailablePlayer;
    a.key("ArrowDown");
    a.key("ArrowUp");
    a.key("Enter");
    expect(a.reqs("pick")).toEqual([{ op: "pick", playerId: first.id }]);
    expect(r.view.userOnClock).toBe(true);
    expect(r.view.userPicksMade).toBe(1);
    expect(r.view.picks.find((e) => e.playerId === first.id)?.teamId).toBe(r.view.userTeam);
    expect(r["sel"]).toBe(0);
    expect(r["digest"]).toMatch(/^Since your last pick: \d+ picks\./);
    // A held Enter never drafts (Decision 6).
    const before = a.reqs("pick").length;
    a.key("Enter", { repeat: true });
    expect(a.reqs("pick")).toHaveLength(before);
  });

  it("FR7: A takes the player the preview named", () => {
    const a = roomApp();
    startDraft(a);
    for (let i = 0; i < 3; i++) {
      const r = a.room();
      const preview = r["preview"] as { playerId: string; name: string } | null;
      if (preview === null) throw new Error("no preview");
      // The drafted line holds the status until the next key; a move brings the preview back.
      a.key("ArrowDown");
      expect(a.hh.call<string>("roomStatus")).toContain(D.shortName(preview.name));
      a.key("a");
      const mine = r.view.picks.filter((e) => e.teamId === r.view.userTeam).at(-1);
      expect(mine?.playerId).toBe(preview.playerId);
      expect(mine?.by).toBe("auto");
    }
  });

  it("FR8: T marks a target (saved); the Targets tab lists it; T again unmarks", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    a.key("ArrowDown");
    const id = (D.boardRows(r.view, "All", "overall")[1] as AvailablePlayer).id;
    a.key("t");
    expect(a.reqs("setTarget").at(-1)).toEqual({ op: "setTarget", playerId: id, on: true });
    expect(r.view.user.targetsAvailable).toEqual([id]);
    expect(((a.app as unknown as { fr: { record: { save: { draft: { targets: string[] } } } } }).fr.record.save.draft.targets)).toEqual([id]);
    // The highlight stays on him; Right goes to the Targets tab, which lists only him.
    expect(r["sel"]).toBe(1);
    a.key("ArrowRight");
    expect(r["tab"]).toBe(1);
    expect(a.hh.call<{ rows: AvailablePlayer[] }>("roomBoard").rows.map((p) => p.id)).toEqual([id]);
    a.key("t");
    expect(r.view.user.targetsAvailable).toEqual([]);
    expect(a.hh.call<S.ScreenModel>("screenModel").rows[0]).toMatchObject({ on: false });
    a.key("Enter");
    expect(a.hh.call<string>("roomStatus")).toBe("No targets yet. Press T on a player to mark him.");
  });

  it("Left and Right step the position tab; S and Shift+S cycle the sort; both keep their values after a pick", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    a.key("ArrowLeft");
    expect(D.DRAFT_TABS[r["tab"] as number]).toBe("P");
    a.key("ArrowRight");
    a.key("ArrowRight");
    a.key("ArrowRight");
    expect(D.DRAFT_TABS[r["tab"] as number]).toBe("QB");
    a.key("s");
    expect(r["sort"]).toBe("accuracy");
    a.key("S", { shiftKey: true });
    expect(r["sort"]).toBe("overall");
    a.key("S", { shiftKey: true });
    expect(r["sort"]).toBe("awareness");
    const rows = a.hh.call<{ rows: AvailablePlayer[] }>("roomBoard").rows;
    expect(rows.every((p) => p.position === "QB")).toBe(true);
    expect(rows.map((p) => p.id)).toEqual(sortAvailable(r.view.available.filter((p) => p.position === "QB"), "awareness").map((p) => p.id));
    a.key("Enter");
    expect(D.DRAFT_TABS[r["tab"] as number]).toBe("QB");
    expect(r["sort"]).toBe("awareness");
  });

  it("Decision 6: an extra player takes two presses with the count-of-target sentence; any other key disarms", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    // Fill the kicker target by hand: K is at the end of the tabs.
    a.key("ArrowLeft");
    a.key("ArrowLeft");
    expect(D.DRAFT_TABS[r["tab"] as number]).toBe("K");
    const target = r.view.user.positions.K.target;
    for (let i = 0; i < target; i++) a.key("Enter");
    expect(r.view.user.positions.K.count).toBe(target);
    const sent = a.reqs("pick").length;
    const p = a.hh.call<{ rows: AvailablePlayer[] }>("roomBoard").rows[0] as AvailablePlayer;
    expect(p.use).toBe("extra");
    expect(p.legal).toBe(true);
    a.key("Enter");
    expect(a.reqs("pick")).toHaveLength(sent);
    expect(a.hh.call<string>("roomStatus")).toBe(D.extraGuard(r.view.user.positions.K));
    a.key("ArrowDown");
    a.key("ArrowUp");
    a.key("Enter");
    expect(a.reqs("pick")).toHaveLength(sent);
    a.key("Enter");
    expect(a.reqs("pick")).toHaveLength(sent + 1);
  });

  it("FR10: Auto-draft the rest passes its confirm, sends setAutoDraft on, and runs to the recap; Roster opens F9 without a ranks request", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Escape");
    expect(a.top().id).toBe("draftMenu");
    const menu = a.hh.call<S.ScreenModel>("screenModel");
    expect(menu.rows[1]?.note).toBe(`your ${a.room().view.userPicksTotal} picks left are made for you`);
    a.key("2");
    expect(a.top().id).toBe("draftAutoConfirm");
    expect(a.reqs("setAutoDraft")).toHaveLength(0);
    a.key("1");
    expect(a.reqs("setAutoDraft")).toEqual([{ op: "setAutoDraft", on: true }]);
    expect(a.top().id).toBe("draftRecap");
    const r = a.room();
    expect(r.view.done).toBe(true);
    expect(r["recap"]).not.toBeNull();
    expect(D.autoDraftedCount(r.view)).toBe(r.view.userPicksTotal);
    // F6 rows from slice 3: Start the season, Roster, League, Esc Franchise menu.
    expect(a.hh.call<S.ScreenModel>("screenModel").rows.map((x) => x.label)).toEqual(["Start the season", "Roster", "League", "Franchise menu"]);
    // The stored record is the finished draft.
    expect(((a.app as unknown as { fr: { record: { save: { phase: string } } } }).fr.record.save.phase)).toBe("regularSeason");
    a.key("2");
    expect(a.top().id).toBe("fRoster");
    expect(a.reqs("teamSummary").at(-1)).toEqual({ op: "teamSummary", teamId: r.view.userTeam });
    const roster = a.top() as unknown as { summary: TeamSummary | null };
    expect(roster.summary?.teamId).toBe(r.view.userTeam);
    const lines = a.hh.call<{ p: { position: Position }; depth: string }[]>("rosterLines", a.top());
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]?.depth).toBe("1st");
    a.key("Enter");
    expect(a.top().id).toBe("fCard");
    a.key("ArrowRight");
    expect(a.top()["index"]).toBe(1);
    // FR22: no ranks request anywhere on these screens.
    expect(a.sent.some((m) => m.t === "ranks")).toBe(false);
    const body = a.hh.call<FakeEl[]>("franchiseCardBody", a.top());
    expect(JSON.stringify(body.map((b) => b.textContent))).not.toMatch(/Rank of|Compared with/);
  });

  it("C: Compare teams opens over the room; S keeps the highlighted team; Enter opens that team's roster", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    expect(a.top().id).toBe("compare");
    a.key("ArrowDown");
    a.key("ArrowDown");
    const r = a.room();
    const teams = r["teams"] as never;
    const before = D.compareOrder(r.view.summaries, teams, "team")[a.top()["sel"] as number]?.teamId;
    a.key("s");
    expect(a.top()["sort"]).toBe(1);
    expect(D.compareOrder(r.view.summaries, teams, "offense")[a.top()["sel"] as number]?.teamId).toBe(before);
    a.key("Enter");
    expect(a.top()).toMatchObject({ id: "fRoster", teamId: before });
    a.key("Escape");
    expect(a.top().id).toBe("compare");
  });

  it("FR9: at 1x the beat lasts at most revealMaxMs; Space ends it at once; the board is never live under it", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    // The opening's 5 picks before yours ran as a beat: let it finish.
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    const r = a.room();
    expect(r["beat"]).toBeNull();
    a.key("Enter");
    const beat = r["beat"] as { picks: unknown[]; step: number } | null;
    expect(beat).not.toBeNull();
    if (beat === null) return;
    expect(beat.step * beat.picks.length).toBeLessThanOrEqual(MOTION.draft.revealMaxMs);
    expect(a.hh.call<S.ScreenModel>("screenModel").id).toBe("draftFeed");
    // P pauses: time passes, nothing more is revealed.
    a.key("p");
    const shown = (r["beat"] as { shown: number }).shown;
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    expect((r["beat"] as { shown: number }).shown).toBe(shown);
    a.key("p");
    a.key(" ");
    expect(r["beat"]).toBeNull();
    expect(r.view.userOnClock).toBe(true);
    expect(a.hh.call<S.ScreenModel>("screenModel").id).toBe("draftRoom");
  });

  it("FR10 at 1x (revision 3): one runDraft to the end, no beat, keys ignored until the recap", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Escape");
    a.key("2");
    const runs = a.reqs("runDraft").length;
    a.key("1", {}, true);
    const r = a.room();
    expect(r["auto"]).toBe("running");
    expect(a.hh.call<S.ScreenModel>("screenModel").rows).toHaveLength(0);
    a.pumpOne();
    // Space, Esc and Enter do nothing while it runs.
    for (const k of [" ", "Escape", "Enter"]) a.key(k, {}, true);
    expect(a.top().id).toBe("draft");
    a.pump();
    expect(r["beat"]).toBeNull();
    expect(a.reqs("runDraft").slice(runs)).toEqual([{ op: "runDraft", through: "end" }]);
    expect(a.reqs("setAutoDraft").filter((x) => x.op === "setAutoDraft" && !x.on)).toHaveLength(0);
    expect(a.top().id).toBe("draftRecap");
  });

  it("Resume mid-draft: Continue loads the saved record and lands in the room at the current pick with its targets", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("ArrowDown");
    a.key("t");
    const r = a.room();
    const pick = r.view.overallPick;
    const targets = r.view.user.targets;
    a.key("Escape");
    a.key("5");
    expect(a.top().id).toBe("title");
    expect((a.app as unknown as { fr: { room: unknown } }).fr.room).toBeNull();
    const b = roomApp();
    const fr = (b.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["record"] = (a.app as unknown as { fr: { record: unknown } }).fr.record;
    fr["stored"] = (a.app as unknown as { fr: { stored: unknown } }).fr.stored;
    b.key("3");
    b.key("1");
    expect(b.top().id).toBe("draft");
    expect(b.room().view.overallPick).toBe(pick);
    expect(b.room().view.user.targets).toEqual(targets);
    expect(b.room()["digest"]).toMatch(/^Since your last pick: \d+ picks?\./);
  });

  it("the room's frame builds in the fake DOM with the bug, ticker, tracker rows, board and detail pane", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    const frame = a.hh.call<FakeEl>("menuFrame");
    const text = frame.textContent;
    expect(frame.querySelector(".draft-bug")).not.toBeNull();
    expect(text).toContain("ON THE CLOCK");
    expect(frame.querySelectorAll(".tracker-table tr")).toHaveLength(11);
    expect(frame.querySelector(".draft-ticker")?.querySelectorAll(".tick").length).toBeGreaterThanOrEqual(3);
    expect(frame.querySelectorAll(".board-table .sel")).toHaveLength(1);
    expect(frame.querySelector(".draft-detail")?.textContent).toMatch(/Would be your 1st|Would be your \d+(st|nd|rd|th)/);
    // Esc Menu sits in the top band, so the legend has the other six (art-director gate, spec F5 Legend).
    expect(frame.querySelectorAll(".legend-key").map((b) => b.getAttribute("data-key"))).toEqual(["Enter", "T", "A", "Left", "S", "C"]);
    // One status line.
    expect(frame.querySelectorAll(".draft-skills")).toHaveLength(0);
  });
});

describe("FR15 and FR17 (slice 2): no real names, no literals in the new code", () => {
  const root = join(import.meta.dirname, "../../..");
  const src = (f: string): string => readFileSync(join(root, f), "utf8");

  it("draftRoom.ts and draftDom.ts carry no real league name and no color or duration literal", () => {
    const REAL = /\b(NFL|AFC|NFC|Super Bowl|Lombardi|National Football|Wild Card|Divisional Round|Conference Championship)\b/;
    for (const f of ["packages/app/src/ui/draftRoom.ts", "packages/app/src/ui/draftDom.ts"]) {
      const t = src(f).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(t.match(REAL), f).toBeNull();
      expect(t.match(/#[0-9a-f]{6}\b|rgba?\(|\b\d+\s*ms\b|setTimeout/gi), f).toBeNull();
    }
  });

  it("the slice 2 CSS uses tokens for every color, radius, shadow color and duration", () => {
    const css = src("packages/app/src/styles.css");
    const from = css.indexOf("/* Franchise screens, slice 2");
    expect(from).toBeGreaterThanOrEqual(0);
    const bad: string[] = [];
    for (const decl of css.slice(from).replace(/\/\*[\s\S]*?\*\//g, "").split(";")) {
      const d = decl.trim();
      if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(d)) bad.push(`color literal: ${d}`);
      const prop = d.replace(/^[^{]*\{\s*/, "");
      if (/^border-radius\s*:/.test(prop) && /\d+px\b/.test(prop.replace(/var\([^)]*\)/g, ""))) bad.push(`radius literal: ${d}`);
      if (/\d+ms\b/.test(d)) bad.push(`duration literal: ${d}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("review fixes: T waits for draft requests, stale choices recover, held keys, the menu holds the draft", () => {
  afterEach(() => vi.useRealTimers());

  it("T while a pick is out sends nothing and says so; two quick T presses send one setTarget", () => {
    const a = roomApp();
    startDraft(a);
    const name = D.shortName((D.boardRows(a.room().view, "All", "overall")[0] as AvailablePlayer).name);
    a.key("Enter", {}, true);
    a.key("t", {}, true);
    expect(a.reqs("setTarget")).toHaveLength(0);
    expect(a.hh.call<string>("roomStatus")).toBe(`Still drafting ${name}...`);
    a.pump();
    a.key("ArrowDown");
    a.key("t", {}, true);
    a.key("t", {}, true);
    expect(a.reqs("setTarget")).toHaveLength(1);
    a.pump();
    expect(a.room().view.user.targets).toHaveLength(1);
    a.key("t");
    expect(a.reqs("setTarget")).toHaveLength(2);
    expect(a.room().view.user.targets).toHaveLength(0);
  });

  it("a target or pick the board moved past (alreadyDrafted) is a status line and a fresh view, not the error screen", () => {
    const a = roomApp();
    startDraft(a);
    const gone = a.room().view.picks[0];
    if (gone === undefined) throw new Error("no pick");
    const send = (req: FranchiseRequest, intent: string): void => (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend(req, intent);
    // As if T had been pressed on a player an AI team took before the reply.
    a.room()["targetOut"] = true;
    send({ op: "setTarget", playerId: gone.playerId, on: true }, "roomTarget");
    a.pump();
    expect(a.top().id).toBe("draft");
    expect(a.hh.call<string>("roomStatus")).toBe("That player was just drafted. The board is up to date.");
    expect(a.room()["targetOut"]).toBe(false);
    expect(a.reqs("draftView").length).toBeGreaterThanOrEqual(2);
    // And a pick of him.
    a.room()["busy"] = "X";
    send({ op: "pick", playerId: gone.playerId }, "roomPick");
    a.pump();
    expect(a.top().id).toBe("draft");
    expect(a.room()["busy"]).toBeNull();
    expect(a.hh.call<string>("roomStatus")).toBe("That player was just drafted. The board is up to date.");
    // The board still works.
    a.key("Enter");
    expect(a.room().view.userPicksMade).toBe(1);
  });

  it("held arrows, Page Down and End move the highlight; a held Enter, A or T does nothing", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    a.key("ArrowDown", { repeat: true });
    a.key("ArrowDown", { repeat: true });
    expect(r["sel"]).toBe(2);
    a.key("PageDown", { repeat: true });
    expect(r["sel"]).toBe(12);
    a.key("Home", { repeat: true });
    expect(r["sel"]).toBe(0);
    a.key("End", { repeat: true });
    expect(r["sel"]).toBe(a.hh.call<{ rows: unknown[] }>("roomBoard").rows.length - 1);
    for (const k of ["Enter", "a", "t"]) a.key(k, { repeat: true });
    expect(a.reqs("pick")).toHaveLength(0);
    expect(a.reqs("autoPick")).toHaveLength(0);
    expect(a.reqs("setTarget")).toHaveLength(0);
  });

  it("Esc while a pick is out: no runDraft goes out until the menu closes", () => {
    const a = roomApp();
    startDraft(a);
    const runs = a.reqs("runDraft").length;
    a.key("Enter", {}, true);
    a.key("Escape", {}, true);
    expect(a.top().id).toBe("draftMenu");
    a.pump();
    expect(a.room().view.userPicksMade).toBe(1);
    expect(a.reqs("runDraft")).toHaveLength(runs);
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    expect(a.reqs("runDraft")).toHaveLength(runs + 1);
    expect(a.room().view.userOnClock).toBe(true);
  });

  it("a beat that starts under the menu starts paused and runs when the menu closes", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Enter", {}, true);
    a.pumpOne();
    // The pick is in; its save and the AI picks' run are still out when Esc opens the menu.
    a.key("Escape", {}, true);
    a.pump();
    const r = a.room();
    const beat = r["beat"] as { paused: boolean; shown: number } | null;
    expect(beat?.paused).toBe(true);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    expect((r["beat"] as { shown: number }).shown).toBe(1);
    a.key("Escape");
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    expect(r["beat"]).toBeNull();
    expect(r.view.userOnClock).toBe(true);
  });

  it("auto-draft (revision 3): Esc can't open the menu while it runs; it finishes in one request", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Escape");
    a.key("2");
    const runs = a.reqs("runDraft").length;
    a.key("1", {}, true);
    expect(a.room()["auto"]).toBe("running");
    a.key("Escape", {}, true);
    expect(a.top().id).toBe("draft");
    a.pump();
    expect(a.reqs("runDraft")).toHaveLength(runs + 1);
    expect(a.top().id).toBe("draftRecap");
  });
});

describe("art-director gate: one cursor, the card header, the tracker's type", () => {
  it("F4, F5c3, F5d and F9 draw their choices as legend key hints, not menu rows; the table line is the cursor", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    let frame = a.hh.call<FakeEl>("menuFrame");
    expect(frame.querySelectorAll(".draft-overlay .rows")).toHaveLength(0);
    expect(frame.querySelectorAll(".draft-overlay .legend-key").map((b) => b.getAttribute("data-key"))).toEqual(["S", "Enter"]);
    // docs/specs/m2-close-and-back.md: Close by the title, not an Esc key in the legend.
    expect(frame.querySelectorAll(".draft-overlay .close-btn")).toHaveLength(1);
    // Two headed columns per team on the comparison side.
    a.key("ArrowDown");
    frame = a.hh.call<FakeEl>("menuFrame");
    expect(frame.querySelector(".compare-side thead")?.textContent).toContain("CountAvgCountAvg");
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    frame = a.hh.call<FakeEl>("menuFrame");
    expect(frame.querySelectorAll(".rows")).toHaveLength(0);
    expect(frame.querySelectorAll(".key-legend .legend-key").map((b) => b.getAttribute("data-key"))).toEqual(["1", "Enter"]);
    expect(frame.querySelectorAll(".close-btn")).toHaveLength(1);
    a.key("Escape");
    a.key("Escape");
    a.key("Escape");
    a.key("3");
    expect(a.top().id).toBe("draftLog");
    frame = a.hh.call<FakeEl>("menuFrame");
    expect(frame.querySelectorAll(".draft-overlay .rows")).toHaveLength(0);
    expect(frame.querySelectorAll(".draft-overlay .legend-key")).toHaveLength(1);
    expect(frame.querySelectorAll(".draft-overlay .close-btn")).toHaveLength(1);
  });

  it("the franchise card's header band is a team plate (fill and ring from CSS on .card-head.team-band)", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("Escape");
    a.key("2");
    a.key("1");
    a.key("2");
    a.key("Enter");
    const body = a.hh.call<FakeEl[]>("franchiseCardBody", a.top());
    const head = body[0]?.querySelector(".card-head");
    expect(head?.classes).toContain("team-band");
    expect(head?.style["--team-fill"]).toMatch(/^#/);
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
    expect(css).toMatch(/\.card-head\.team-band \{\s*background: var\(--team-fill\);/);
    expect(css).not.toMatch(/--bar-scale: var\(--text-scale\)/);
  });

  it("the tracker sets only the nickname and numbers in display type; a missing average is words", () => {
    const a = roomApp();
    startDraft(a);
    const frame = a.hh.call<FakeEl>("menuFrame");
    const t = frame.querySelector(".draft-tracker");
    expect(t?.textContent).toContain("No average yet");
    for (const el of t?.querySelectorAll(".big-num") ?? []) expect(el.textContent).toMatch(/^\d+\.\d$/);
  });
});

describe("revision 3: kickers and punters off All, their counts and lines", () => {
  it("All drops K and P with a gapless order; each tab's count is the worker's fields; the K/P lines", () => {
    for (const v of [opening, midway]) {
      const all = D.boardRows(v, "All", "overall");
      expect(all.some((p) => p.position === "K" || p.position === "P")).toBe(false);
      expect(D.tabCount(v, "All")).toBe(all.length);
      expect(D.tabCount(v, "All")).toBe(v.availableCount - v.user.positions.K.available - v.user.positions.P.available);
      for (const pos of ["K", "P", "QB"] as const) expect(D.tabCount(v, pos)).toBe(D.boardRows(v, pos, "overall").length);
      expect(D.tabCount(v, "Targets")).toBe(v.user.targetsAvailable.length);
    }
    expect(D.boardAnnouncement("All", "overall", 1600)).toBe("All but kickers and punters, sorted by overall, 1,600 available.");
    expect(D.emptyBoardText("All", true)).toBe("Only kickers and punters are left. They're on the K and P tabs.");
    const off = [{ legal: false }, { legal: false }];
    const pos = (k: boolean, p: boolean): Pick<DraftView, "user"> => ({ user: { ...opening.user, positions: { ...opening.user.positions, K: { ...opening.user.positions.K, legal: k }, P: { ...opening.user.positions.P, legal: p } } } });
    expect(D.onlySpecialistsLine(pos(true, true), "All", off)).toBe("You can only draft a kicker or punter now. They're on the K and P tabs.");
    expect(D.onlySpecialistsLine(pos(true, false), "All", off)).toBe("You can only draft a kicker now. He's on the K tab.");
    expect(D.onlySpecialistsLine(pos(true, true), "All", [{ legal: true }])).toBeNull();
    expect(D.onlySpecialistsLine(pos(true, true), "QB", off)).toBeNull();
    const k = opening.available.find((p) => p.position === "K") as AvailablePlayer;
    expect(D.previewTabHint({ playerId: k.id, position: "K" }, "All", [])).toBe("He's on the K tab.");
    expect(D.previewTabHint({ playerId: k.id, position: "K" }, "K", [])).toBe("");
    expect(D.previewTabHint({ playerId: k.id, position: "K" }, "Targets", [k.id])).toBe("");
    expect(D.previewTabHint({ playerId: k.id, position: "K" }, "Targets", [])).toBe("He's on the K tab.");
  });

  it("FR10: auto-draft confirmed while a hand pick is out waits for it: one save, after the run, and no 'You drafted' line", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter", {}, true);
    a.key("Escape", {}, true);
    a.key("2", {}, true);
    const saves = a.reqs("save").length;
    a.key("1", {}, true);
    expect(a.reqs("setAutoDraft")).toHaveLength(0);
    a.pump();
    expect(a.top().id).toBe("draftRecap");
    expect(a.reqs("save").length).toBe(saves + 1);
    expect(a.reqs("runDraft").at(-1)).toEqual({ op: "runDraft", through: "end" });
    expect((a.hh.app as unknown as { root: { live: { textContent: string } } }).root.live.textContent).toMatch(/^Draft complete\. \d+ of your picks were auto-drafted\.$/);
  });

  it("FR10: auto-draft confirmed while a pick is out that the worker refuses still starts, after the refusal's refresh", () => {
    const a = roomApp();
    startDraft(a);
    const gone = a.room().view.picks[0];
    if (gone === undefined) throw new Error("no pick");
    // As if Enter had been pressed on a player an AI team took before the reply (alreadyDrafted).
    a.room()["busy"] = "X";
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "pick", playerId: gone.playerId }, "roomPick");
    a.key("Escape", {}, true);
    a.key("2", {}, true);
    const runs = a.reqs("runDraft").length;
    a.key("1", {}, true);
    a.pump();
    expect(a.top().id).toBe("draftRecap");
    expect(a.reqs("runDraft").slice(runs)).toEqual([{ op: "runDraft", through: "end" }]);
  });

  it("FR10 with FR26: auto-draft confirmed while the resume's setAutoDraft off is out still starts", () => {
    const a = roomApp();
    startDraft(a);
    (a as unknown as { fs: FranchiseSession }).fs.handle({ op: "setAutoDraft", on: true });
    a.hh.call("openDraftRoom");
    a.pumpOne();
    expect(a.reqs("setAutoDraft").at(-1)).toEqual({ op: "setAutoDraft", on: false });
    a.key("Escape", {}, true);
    a.key("2", {}, true);
    a.key("1", {}, true);
    a.pump();
    expect(a.top().id).toBe("draftRecap");
    expect(a.reqs("setAutoDraft").at(-1)).toEqual({ op: "setAutoDraft", on: true });
    expect(a.reqs("runDraft").at(-1)).toEqual({ op: "runDraft", through: "end" });
  });

  it("FR26: resuming a save with autoDraft on turns it off and opens the board at the user's pick with its line", () => {
    const a = roomApp();
    startDraft(a);
    // The state a save could hold after an error between setAutoDraft and runDraft: autoDraft on.
    (a as unknown as { fs: FranchiseSession }).fs.handle({ op: "setAutoDraft", on: true });
    const runs = a.reqs("runDraft").length;
    a.hh.call("openDraftRoom");
    a.pump();
    expect(a.reqs("setAutoDraft").at(-1)).toEqual({ op: "setAutoDraft", on: false });
    expect(a.room().view.userOnClock).toBe(true);
    expect(a.room()["auto"]).toBe("off");
    expect(a.reqs("runDraft").slice(runs).every((r) => r.op === "runDraft" && r.through === "nextUserPick")).toBe(true);
    expect(a.hh.call<string>("roomStatus")).toMatch(/^Auto-draft didn't finish\. You're on the clock\./);
  });
});
