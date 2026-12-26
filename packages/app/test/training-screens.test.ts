// Engineer's tests for the training screens (docs/specs/m5-your-guy-design.md, rules from
// docs/specs/m5-your-guy-systems.md): the pure words in training.ts, his name on the field and on
// the plate, the first star play's hold, and the App driven from the draft through a pick, a drill,
// a failed save, a simmed week and his own game against a real FranchiseSession in Node.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, StarDistance, TrainingCandidate, TrainingChoice, TrainingProjectView, TrainingView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionAnswer, DecisionRequest, PlayEvent } from "../src/engine/types";
import type { FrameOpts } from "../src/ui/field";
import { placeNumbers, type MarkPx } from "../src/ui/marks";
import type { Moment } from "../src/ui/moments";
import { plateWords } from "../src/ui/plate";
import type { ScreenModel } from "../src/ui/screens";
import * as T from "../src/ui/training";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { TOUCHDOWN } from "./fixtures";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const star = (trainingsToGo: number, over: Partial<StarDistance> = {}): StarDistance => ({ rating: "speed", value: 90 - trainingsToGo, trainingsToGo, reachable: true, ...over });
const cand = (playerId: string, s: StarDistance | null, over: Partial<TrainingCandidate> = {}): TrainingCandidate => ({ playerId, name: `Dan ${playerId}`, position: "WR", number: 81, starter: true, star: s, ...over });
const drill = (rating: string, over: Partial<TrainingChoice> = {}): TrainingChoice => ({ rating, star: true, from: 86, to: 87, chosen: false, putsStarOutOfReach: false, blocked: null, ...over });
const project = (over: Partial<TrainingProjectView> = {}): TrainingProjectView => ({
  ...cand("P1", null),
  name: "Dan Okafor",
  star: star(4),
  choices: [drill("speed"), drill("hands", { star: false, from: 70, to: 71 })],
  ifNotChosen: "speed",
  season: { playerId: "P1", games: 0, starPlays: 0 },
  linesSince: null,
  games: [],
  firstStarPlay: { made: null, shown: null },
  ...over,
});
const view = (over: Partial<TrainingView> = {}): TrainingView => ({ on: true, starThreshold: 90, cap: 10, trainingsLeft: 10, week: 5, project: null, tradedAway: null, candidates: [], sessions: [], ...over });
const receiving = { targets: 9, catches: 6, yards: 84, touchdowns: 0 } as unknown as NonNullable<TrainingProjectView["season"]["receiving"]>;

describe("training.ts: who to pick", () => {
  it("suggests at most five starters: 3 to 8 away first, one away last, nobody out of reach, on already, or without a star rating", () => {
    const v = view({ candidates: [cand("on", star(0)), cand("one", star(1)), cand("two", star(2)), cand("three", star(3)), cand("bench", star(3), { starter: false }), cand("eight", star(8)), cand("nine", star(9)), cand("far", star(20, { reachable: false })), cand("OL", null, { position: "OL" })] });
    expect(T.suggestions(v)).toMatchObject({ none: false });
    expect(T.suggestions(v).list.map((c) => c.playerId)).toEqual(["three", "eight", "two", "nine", "one"]);
    const many = view({ candidates: Array.from({ length: 9 }, (_, i) => cand(`c${i}`, star(4))) });
    expect(T.suggestions(many).list).toHaveLength(5);
  });

  it("with nobody in reach, offers the closest and says none can get there; never his own guy again", () => {
    const v = view({ project: project({ playerId: "a" }), candidates: ["a", "b", "c"].map((id) => cand(id, star(15, { reachable: false }))) });
    expect(T.suggestions(v).none).toBe(true);
    expect(T.suggestions(v).list.map((c) => c.playerId)).toEqual(["b", "c"]);
  });

  it("a position with no star plays can't be picked, nor can a quarterback yet", () => {
    expect(T.pickBlock(cand("x", null, { position: "OL" }))).toBe("no star plays at this position");
    expect(T.pickBlock(cand("w", star(5), { position: "WR" }))).toBeNull();
    expect(T.pickBlock(cand("q", null, { position: "QB" }))).toBe("quarterbacks can't train yet");
  });

  it("words: the countdown, the bench, and out of reach", () => {
    expect(T.candidateText(cand("Okafor", star(4)), 90)).toBe("D. Okafor, WR. Speed 86. 4 trainings to go.");
    expect(T.rosterPickText(cand("Okafor", star(1), { starter: false }), 90)).toBe("D. Okafor, WR. Speed 89. 1 training to go. Backup. May not play.");
    expect(T.distanceText(star(0), 90)).toBe("Star plays are on.");
    expect(T.distanceText(star(12, { reachable: false }), 90)).toBe("Can't reach 90 this season.");
  });
});

describe("training.ts: his screens", () => {
  it("drills are rows 1 on, then Change your guy; a blocked one gives its reason", () => {
    const p = project({ choices: [drill("speed", { chosen: true }), drill("hands", { star: false }), drill("routeRunning", { star: false, putsStarOutOfReach: true, blocked: { code: "trainingCapReached" } as unknown as TrainingChoice["blocked"] })] });
    const rows = T.drillRows(view({ project: p }), p, "finish your game first");
    expect(rows.map((r) => r.key)).toEqual(["1", "2", "3", "4"]);
    expect(rows[0]).toMatchObject({ on: true, label: "Speed: 86 to 87", note: "This week's training. Star rating." });
    expect(rows[1]).toMatchObject({ note: "Too small to notice in a game." });
    expect(rows[2]).toMatchObject({ on: false, reason: "no training left this season" });
    expect(rows[3]).toMatchObject({ on: false, reason: "finish your game first" });
    expect(T.drillRows(view(), project({ choices: [drill("speed", { putsStarOutOfReach: true })] }), null)[0]).toMatchObject({ note: "Star rating. Puts 90 out of reach this season." });
  });

  it("a drill reads from, now to, and how far is left", () => {
    const p = project({ star: star(3), choices: [drill("speed", { chosen: true })] });
    expect(T.drilledText(p, 90)).toEqual({ shown: "Speed 86, now 87. 3 to go.", spoken: "Speed 87. 3 to go." });
  });

  it("the hub row: pick, loading, his countdown, and after a trade", () => {
    expect(T.hubGuy(null)).toBeNull();
    expect(T.hubGuy(view())).toEqual({ label: "Pick your guy" });
    expect(T.hubGuy(view({ project: project() }))).toEqual({ label: "Your guy: Okafor", note: "4 trainings to go. Ready to train." });
    expect(T.hubGuy(view({ project: project({ choices: [drill("speed", { chosen: true })] }) }))?.note).toBe("4 trainings to go. Trained this week.");
    expect(T.hubGuy(view({ tradedAway: { playerId: "P1", name: "Dan Okafor" } }))?.label).toBe("Okafor was traded. Pick your guy");
  });

  it("his season line: none before a game, his position's numbers, and 'Since week' for an old save", () => {
    expect(T.seasonLineText(project())).toBeNull();
    const season = { playerId: "P1", games: 1, starPlays: 0, receiving };
    expect(T.seasonLineText(project({ season }))).toBe("Okafor for your team, playoffs included: 1 game, 6 catches, 84 yds. Star plays: 0.");
    expect(T.seasonLineText(project({ season, linesSince: 6 }))).toBe("Since week 6, Okafor for your team, playoffs included: 1 game, 6 catches, 84 yds. Star plays: 0.");
  });

  it("week results: his training, his game, and a first star play only from a simmed game; nothing with nobody picked", () => {
    const line = { receiving, starPlays: 1 } as unknown as TrainingProjectView["games"][number]["line"];
    const p = project({ games: [{ gameId: "g5", week: 5, line }], firstStarPlay: { made: { gameId: "g5", week: 5 }, shown: null } });
    const v = view({ project: p, sessions: [{ week: 5, playerId: "P1", name: p.name, rating: "speed", from: 86, to: 87 }] });
    const by = (playedBy: string) => new Map([["g5", { playedBy }]]) as unknown as Parameters<typeof T.weekLines>[2];
    expect(T.weekLines(v, 5, by("sim"))).toEqual(["Okafor trained speed: 86, now 87.", "Okafor: 6 catches, 84 yds. Star plays: 1.", "Okafor made his first star play."]);
    expect(T.weekLines(v, 5, by("user"))).toHaveLength(2);
    expect(T.weekLines(view(), 5, by("sim"))).toEqual([]);
  });

  it("traded before his first training, the hub still names him; a failed first pick names nobody", () => {
    const him = project();
    const gone = view({ candidates: [cand("P2", star(3))] });
    const kept = T.keepTradedAway(view({ project: him }), gone);
    expect(T.hubGuy(kept)?.label).toBe("Okafor was traded. Pick your guy");
    // The next view keeps him; picking someone else drops him.
    expect(T.keepTradedAway(kept, gone).tradedAway?.name).toBe("Dan Okafor");
    expect(T.keepTradedAway(kept, view({ project: project({ playerId: "P2" }) })).tradedAway).toBeNull();
    expect(T.keepTradedAway(view({ project: him }), view({ candidates: [him] })).tradedAway).toBeNull();
    expect(T.keepTradedAway(null, gone).tradedAway).toBeNull();
  });

  it("the trade warning shows only while he is in the offer", () => {
    const v = view({ project: project() });
    expect(T.tradeWarning(v, ["P2", "P1"])).toBe("Okafor is your guy. If this goes through, you'll pick another.");
    expect(T.tradeWarning(v, ["P2"])).toBeNull();
    expect(T.tradeWarning(view(), ["P1"])).toBeNull();
  });
});

const starPlay = (player: string): PlayEvent => ({ ...TOUCHDOWN, standout: { player } }) as unknown as PlayEvent;

describe("in his games", () => {
  it("credits him alone, for his role in the play", () => {
    const parts = (TOUCHDOWN.play.detail as { participants?: Record<string, string> }).participants ?? {};
    const [role, id] = Object.entries(parts)[0] as [string, string];
    expect(role).not.toBe("");
    expect(T.creditText(TOUCHDOWN, { playerId: id, name: "Dan Okafor" }, {})).toMatch(/^Okafor [a-z ]+\.$/);
    expect(T.creditText(TOUCHDOWN, { playerId: "nobody", name: "Dan Okafor" }, {})).toBeNull();
  });

  it("the first star play is his first in this log, and never again once an earlier game had one", () => {
    const [other, a, b] = [starPlay("P9"), starPlay("P1"), starPlay("P1")];
    const log = [other, a, b];
    const p = project();
    expect(log.map((e) => T.firstStarPlay(e, log, "g1", p))).toEqual([false, true, false]);
    // After a reload the worker says it was shown in this game: the same play, and only it.
    const here = project({ firstStarPlay: { made: null, shown: { gameId: "g1", event: 1 } } });
    expect(log.map((e) => T.firstStarPlay(e, log, "g1", here))).toEqual([false, true, false]);
    const before = project({ firstStarPlay: { made: null, shown: { gameId: "g0", event: null } } });
    expect(log.some((e) => T.firstStarPlay(e, log, "g1", before))).toBe(false);
  });

  it("the plate: his surname and 'First star play.' for him, STANDOUT for anyone else", () => {
    expect(plateWords({ ratingLabel: "speed", value: 90 })).toEqual({ block: "STANDOUT", strip: "Speed 90" });
    expect(plateWords({ ratingLabel: "speed", value: 90, called: "Okafor" })).toEqual({ block: "OKAFOR", strip: "Speed 90" });
    expect(plateWords({ ratingLabel: "speed", value: 90, called: "Okafor", first: true })).toEqual({ block: "OKAFOR", strip: "First star play. Speed 90" });
  });

  it("the field: his name where his number goes, his number when the name would cover someone", () => {
    const mk = (id: string, x: number, over: Partial<MarkPx> = {}): MarkPx => ({ id, side: "O", x, y: 100, ringed: false, named: false, number: 22, show: true, ...over });
    const name = { text: "OKAFOR", w: 50 };
    expect(placeNumbers([mk("him", 100, { name }), mk("b", 300)], 14, 12).map((b) => b.number)).toEqual(["OKAFOR", "22"]);
    // Teammates below, right and left leave no room for the name; the number still fits below.
    const crowd = [mk("him", 100, { name }), mk("l", 78, { y: 122, show: false }), mk("r", 122, { y: 122, show: false }), mk("rr", 130, { show: false }), mk("ll", 70, { show: false })];
    expect(placeNumbers(crowd, 14, 12).map((b) => b.number)).toEqual(["22"]);
  });
});

describe("his name on a narrow window", () => {
  const mk = (id: string, x: number, y: number, over: Partial<MarkPx> = {}): MarkPx => ({ id, side: "O", x, y, ringed: false, named: false, number: 22, show: true, ...over });
  const him = (x: number, y: number, over: Partial<MarkPx> = {}): MarkPx => mk("him", x, y, { name: { text: "DEVERELL", w: 60 }, named: true, ...over });
  const phone = { left: 0, right: 375, top: 0, bottom: 400 };

  it("near a sideline it slides in and stays whole; with no room it is his usual label", () => {
    for (const x of [6, 370]) {
      const b = placeNumbers([him(x, 200)], 14, 12, phone)[0] as { number: string; x: number; w: number };
      expect(b.number).toBe("DEVERELL");
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(375);
    }
    expect(placeNumbers([him(20, 200)], 14, 12, { ...phone, right: 50 }).map((b) => b.number)).toEqual(["22"]);
    // Teammates below and above leave only the sides: at the edge the number goes to the side that shows.
    const edge = [him(366, 200), mk("b", 366, 224, { show: false }), mk("c", 340, 176, { show: false }), mk("d", 366, 176, { show: false }), mk("e", 320, 200, { show: false })];
    const n = placeNumbers(edge, 14, 12, phone)[0] as { number: string; x: number; w: number };
    expect(n.number).toBe("22");
    expect(n.x + n.w / 2).toBeLessThanOrEqual(375);
  });

  it("at the whistle it keeps clear of the chips drawn over the labels", () => {
    const covered = [{ x0: 214, y0: 160, x1: 290, y1: 240 }];
    const b = placeNumbers([him(200, 200, { ringed: true })], 14, 12, { ...phone, covered })[0] as { number: string; x: number; w: number };
    expect(b.number).toBe("DEVERELL");
    expect(b.x + b.w / 2).toBeLessThanOrEqual(214);
  });

  it("the tackler standing on him doesn't take the open spot: the name goes there and the number elsewhere", () => {
    // Desktop's first star play at the whistle: defenders below, left and right, the tackler on him.
    const pile = [mk("tackler", 200, 201, { side: "X", named: true, number: 63 }), mk("a", 175, 210, { side: "X" }), mk("b", 208, 226, { side: "X" }), mk("c", 230, 203, { side: "X" }), him(200, 200, { ringed: true })];
    const boxes = placeNumbers(pile, 14, 12, phone);
    const his = boxes.find((b) => b.id === "him") as { number: string; x: number; y: number; w: number; h: number };
    expect(his.number).toBe("DEVERELL");
    expect(his.y).toBeLessThan(200);
    for (const b of boxes) if (b.id !== "him") expect(Math.abs(b.x - his.x) * 2 < b.w + his.w && Math.abs(b.y - his.y) * 2 < b.h + his.h, b.id).toBe(false);
  });
});

// ---------------------------------------------------------------- the App

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const store = new Map<string, string>();
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});

function inert(): unknown {
  return new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });
}

type Game = { franchise?: string; request: DecisionRequest | null; events: { t: string }[]; result: string } & Record<string, unknown>;

function trainingApp() {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: FranchiseRequest[] = [];
  const fs = new FranchiseSession(prepared, (m: FromWorker) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: ToWorker) => {
        if (m.t !== "franchise") return;
        sent.push(structuredClone(m.req));
        queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
      },
    },
    storage: false,
    hasSave: false,
    checking: false,
    pressed: null,
    queue: Promise.resolve(),
    render: () => undefined,
    renderStatus: () => undefined,
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    applyMode: () => undefined,
    wait: () => Promise.resolve(),
    persist: () => undefined,
    intro: null,
    flights: inert(),
    animator: inert(),
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
  });
  const pump = (): void => {
    for (let q = queue.shift(); q !== undefined; q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
  };
  const settle = async (): Promise<void> => {
    do {
      pump();
      await (hh.app as unknown as { queue: Promise<void> }).queue;
    } while (queue.length > 0);
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const ids = (): string[] => (hh.app["stack"] as { id: string }[]).map((s) => s.id);
  const top = (): string => ids().at(-1) as string;
  const fr = (): { record: { save: FranchiseState } | null; season: { training: TrainingView | null } } => hh.app["fr"] as never;
  const training = (): TrainingView => fr().season.training as TrainingView;
  const model = (): ScreenModel => hh.call<ScreenModel>("screenModel");
  const text = (): string => hh.call<FakeEl>("menuFrame").textContent;
  const game = (): Game => hh.app["game"] as unknown as Game;
  const answer = async (a: DecisionAnswer): Promise<void> => {
    hh.call("sendAnswer", game(), a);
    await settle();
  };
  /** A worker that hasn't answered yet: keys queue requests, `pump` answers them. */
  const press = (k: string): void => void hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  return { hh, app: hh.app, press, fs, sent, pump, settle, key, ids, top, fr, training, model, text, game, answer };
}
type A = ReturnType<typeof trainingApp>;

/** Seed 1 (its team has a back 3 trainings from star plays), auto-drafted, at Start the season. */
function toRecap(a: A): void {
  (a.app["fr"] as unknown as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = (a.app["stack"] as Record<string, unknown>[]).at(-1)?.["f"] as { seed: number; slot: number | "random" };
  f.seed = 1;
  a.hh.call("frSend", { op: "teams", seed: 1 }, "setupTeams");
  a.pump();
  f.slot = 4;
  a.key("4");
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top()).toBe("draftRecap");
}

describe("the App: pick, train, play", () => {
  it("Start the season offers Pick your guy once; Not now leaves nobody picked and the game unchanged", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    expect(a.ids().slice(-2)).toEqual(["hub", "pickGuy"]);
    expect(a.model().rows.length).toBeLessThanOrEqual(7);
    a.key("Escape");
    expect(a.top()).toBe("hub");
    expect(a.model().rows.find((r) => r.key === "6")).toMatchObject({ label: "Pick your guy" });
    expect(a.sent.some((r) => r.op === "setProject")).toBe(false);
    a.hh.call("refreshSeason");
    a.pump();
    expect(a.top()).toBe("hub");
    a.key("1");
    a.key("1");
    await a.settle();
    expect(a.game().franchise).toBeDefined();
    for (let i = 0; i < 12 && a.game().request !== null; i++) {
      expect(a.hh.call<FrameOpts>("frameOpts").names).toBeUndefined();
      await a.answer(scriptedAnswer(a.game().request as DecisionRequest, 5));
    }
  });

  it("picks from the list, saves, trains once, and a failed save puts the old rating back", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    const first = T.suggestions(a.training()).list[0] as TrainingCandidate;
    a.key("1");
    expect(a.top()).toBe("hub");
    expect(a.training().project?.playerId).toBe(first.playerId);
    expect(a.app["status"]).toBe(`${T.surname(first.name)} is your guy. ${T.distanceText(first.star as StarDistance, 90)}`);
    expect(a.fr().record?.save.training?.project).toBe(first.playerId);

    a.key("6");
    expect(a.top()).toBe("guy");
    const rows = a.model().rows;
    expect(rows.length).toBeLessThanOrEqual(7);
    const before = a.training().project as TrainingProjectView;
    a.key("1");
    const chosen = a.training().project?.choices[0] as TrainingChoice;
    expect(chosen).toMatchObject({ chosen: true, from: before.choices[0]?.from });
    expect(a.app["status"]).toBe(T.drilledText(a.training().project as TrainingProjectView, 90).shown);
    expect(a.training().trainingsLeft).toBe(9);

    // The same week's other drill replaces it, but its save fails: the first drill stands.
    let fail: (() => string) | undefined;
    (a.app as unknown as Record<string, unknown>)["storeFranchise"] = (_s: unknown, onFail: () => string) => (fail = onFail);
    a.key("2");
    expect(a.training().project?.choices[1]?.chosen).toBe(true);
    expect(fail?.()).toBe("Couldn't save the training.");
    a.pump();
    expect(a.training().project?.choices.map((c) => c.chosen).slice(0, 2)).toEqual([true, false]);
    await a.settle();
  });

  /** Storage whose writes settle when the test says, like a slow or full IndexedDB. */
  function slowStorage(a: A): { ok: () => void; fail: () => void }[] {
    const writes: { ok: () => void; fail: () => void }[] = [];
    const app = a.app as unknown as Record<string, unknown>;
    app["storage"] = true;
    app["storeFranchise"] = (save: unknown, failed?: () => string, written?: () => void) => {
      (a.app["fr"] as unknown as Record<string, unknown>)["record"] = { writtenAt: "x", save: structuredClone(save) };
      writes.push({ ok: () => void written?.(), fail: () => void (app["status"] = failed?.() ?? "") });
    };
    return writes;
  }
  const finals = (a: A): number => (a.fs.current as FranchiseState).season.results.length;

  it("while a drill is being saved, simming, starting the game and a second drill wait; a failed save undoes only the drill", async () => {
    for (const next of ["sim", "play", "drill"] as const) {
      const a = trainingApp();
      toRecap(a);
      a.key("1");
      a.key("1");
      const writes = slowStorage(a);
      const log = (): number => (a.fs.current as FranchiseState).training?.log.length ?? -1;
      a.key("6");
      const spoken: string[] = [];
      (a.app as unknown as Record<string, unknown>)["say"] = (t: string) => void spoken.push(t);
      a.press("1");
      if (next === "drill") a.press("2");
      else {
        a.press("Escape");
        a.press(next === "sim" ? "2" : "1");
      }
      a.pump();
      expect(a.app["status"], next).not.toBe("");
      expect(log()).toBe(1);
      expect(finals(a)).toBe(0);
      expect(a.top()).toBe(next === "drill" ? "guy" : "hub");
      expect(writes).toHaveLength(1);
      writes[0]?.fail();
      a.pump();
      await a.settle();
      expect(a.app["status"]).toBe("Couldn't save the training.");
      expect(spoken.at(-1)).toBe("Couldn't save the training.");
      expect(log()).toBe(0);
      expect(finals(a)).toBe(0);
      expect(a.fr().record?.save.training?.log).toEqual([]);
      expect(a.training().project?.choices.some((c) => c.chosen)).toBe(false);
      // Nothing is held any more.
      if (next !== "drill") {
        a.press(next === "sim" ? "2" : "1");
        expect(a.top()).toBe(next === "sim" ? "weekResults" : "pregame");
      }
    }
  });

  it("the action pressed while the drill was being saved runs once it is written, and a late failure can't undo it", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    a.key("1");
    const writes = slowStorage(a);
    a.key("6");
    a.key("2");
    a.key("Escape");
    a.key("2");
    expect(a.top()).toBe("hub");
    writes[0]?.ok();
    a.pump();
    await a.settle();
    expect(a.top()).toBe("weekResults");
    expect(finals(a)).toBeGreaterThan(0);
    const done = finals(a);
    writes[0]?.fail();
    a.pump();
    expect(finals(a)).toBe(done);
  });

  it("starting a game shows both teams as trained this week, and keeps the game's own seed", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    a.key("1");
    const p = a.training().project as TrainingProjectView;
    const rating = p.ifNotChosen as string;
    const from = p.choices.find((c) => c.rating === rating)?.from as number;
    a.key("1");
    a.key("1");
    await a.settle();
    const m = a.game()["matchup"] as unknown as { seed: number };
    const cards = JSON.stringify(m);
    const him = JSON.parse(cards, (_k, v: unknown) => v) as unknown;
    const find = (x: unknown): Record<string, unknown> | undefined => {
      if (typeof x !== "object" || x === null) return undefined;
      if ((x as Record<string, unknown>)["id"] === p.playerId) return x as Record<string, unknown>;
      for (const v of Object.values(x)) {
        const got = find(v);
        if (got !== undefined) return got;
      }
      return undefined;
    };
    const card = find(him) as { ratings: Record<string, number>; skills: Record<string, number> };
    expect(card.ratings[rating] ?? card.skills[rating]).toBe(from + 1);
    expect(m.seed).not.toBe(0);
    expect(a.sent.filter((r) => r.op === "startUserGame")).toHaveLength(1);
  });

  it("his screen opens on the drill he gets by default, then on the one chosen", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    a.key("1");
    // A week on the second drill makes it his last one, so it is the default the week after.
    a.key("6");
    a.key("2");
    a.key("Escape");
    a.key("2");
    await a.settle();
    a.key(" ");
    await a.settle();
    expect(a.top()).toBe("hub");
    a.key("6");
    const p = a.training().project as TrainingProjectView;
    const want = p.choices.findIndex((c) => c.rating === p.ifNotChosen);
    expect(want).toBeGreaterThan(0);
    expect(a.app["highlight"]).toBe(want);
    a.key("1");
    a.key("Escape");
    a.key("6");
    expect(a.app["highlight"]).toBe(0);
    expect(T.defaultDrill(project({ ifNotChosen: null }))).toBe(0);
  });

  it("Full roster picks a backup with his snaps, and a position with no star plays can't be picked", () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    const row = a.model().rows.find((r) => r.label === "Full roster");
    a.key(row?.key as string);
    expect(a.top()).toBe("fRoster");
    const lines = (): { p: { id: string; position: string } }[] => a.hh.call("rosterLines", (a.app["stack"] as unknown[]).at(-1));
    const to = (i: number): void => void Object.assign((a.app["stack"] as object[]).at(-1) as object, { sel: i });
    const at = (want: (c: TrainingCandidate) => boolean): number => lines().findIndex((l) => a.training().candidates.some((c) => c.playerId === l.p.id && want(c)));
    to(at((c) => c.star === null));
    a.key("Enter");
    expect(a.training().project).toBeNull();
    const bench = at((c) => c.star !== null && !c.starter);
    to(bench);
    const id = lines()[bench]?.p.id;
    expect(a.text()).toMatch(/Plays about \d+% of snaps\./);
    a.key("Enter");
    expect(a.training().project?.playerId).toBe(id);
    expect(a.top()).toBe("hub");
  });

  it("in his game: his name on the field and in the result line, nobody else's; his first star play holds like a touchdown", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    a.key("1");
    const p = a.training().project as TrainingProjectView;
    const name = T.surname(p.name);
    a.key("1");
    a.key("1");
    await a.settle();
    expect(a.hh.call<FrameOpts>("frameOpts").names).toEqual({ [p.playerId]: name.toUpperCase() });
    let his = 0;
    // 60 answers, and on to his first play: how soon he gets the ball follows the rotation's data.
    for (let i = 0; (i < 60 || his === 0) && a.game().request !== null; i++) {
      await a.answer(scriptedAnswer(a.game().request as DecisionRequest, 5));
      const ev = a.game().events.filter((e) => e.t === "play").at(-1) as PlayEvent | undefined;
      if (ev === undefined) continue;
      const parts = Object.values((ev.play.detail as { participants?: Record<string, string> }).participants ?? {});
      const line = a.hh.call<string | null>("shortOf", a.game(), ev);
      if (line?.includes(name) === true) {
        his++;
        expect(parts).toContain(p.playerId);
      }
    }
    expect(his).toBeGreaterThan(0);

    // The engine naming him its standout is the moment; the same play in quick play, or by another player, is a plain plate.
    const g = a.game();
    const plain = g.events.filter((e) => e.t === "play").at(-1) as PlayEvent;
    const by = (player: string): PlayEvent => ({ ...plain, standout: { player, number: 9, name: p.name, rating: "speed", ratingLabel: "speed", value: 90, side: "O", kind: "bigRun", why: "x" } }) as unknown as PlayEvent;
    const momentOf = (ev: PlayEvent, franchise = true): Moment => {
      const over: Game = { ...g, events: [ev] };
      if (!franchise) delete over.franchise;
      return a.hh.call<{ moment: Moment }>("momentOf", over, ev).moment;
    };
    const first = momentOf(by(p.playerId));
    expect(first.standout).toMatchObject({ called: name, first: true });
    expect(first.minHoldMs).toBeGreaterThanOrEqual(1800);
    // An Auto run stops to show it.
    const shown = { ...plain, after: { ...plain.after, score: plain.before.score } } as PlayEvent;
    const special = { ...shown, standout: by(p.playerId).standout } as PlayEvent;
    expect(a.hh.call<boolean>("bigPlay", { ...g, events: [special] }, special)).toBe(true);
    expect(a.hh.call<boolean>("bigPlay", { ...g, events: [shown] }, shown)).toBe(false);
    expect(momentOf(by("someone")).standout?.called).toBeUndefined();
    expect(momentOf(by(p.playerId), false).standout?.called).toBeUndefined();
  });

  it("week results name him after a simmed week, and the hub carries his season", async () => {
    const a = trainingApp();
    toRecap(a);
    a.key("1");
    a.key("1");
    const name = T.surname((a.training().project as TrainingProjectView).name);
    a.key("2");
    await a.settle();
    expect(a.top()).toBe("weekResults");
    const text = a.text();
    // Nothing was chosen, so the week trained him by itself.
    expect(text).toMatch(new RegExp(`${name} trained [a-z ]+: \\d+, now \\d+\\.`));
    expect(text).toMatch(new RegExp(`${name}: .+ Star plays: \\d+\\.`));
    a.key(" ");
    await a.settle();
    expect(a.top()).toBe("hub");
    expect(a.text()).toMatch(new RegExp(`${name} for your team, playoffs included: 1 game, .+ Star plays: \\d+\\.`));
  });
});
