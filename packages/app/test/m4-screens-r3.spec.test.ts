// Spec checks for M4 franchise screens, revision 3 (docs/specs/m4-franchise-screens.md, "Changes in
// revision 3", FR25 to FR27 and the amended FR8, FR10, FR18, FR20; DESIGN.md trade.valueMeter and the
// franchise Motion line; docs/DECISIONS.md "Settled 2026-12-12"). Written from the spec:
// - FR25: the All tab leaves out kickers and punters; K and P keep their own tabs and Targets; A still
//   drafts a K or P from All, with "He's on the K tab."; the two empty states; the tab never moves itself.
// - FR10 and FR26: auto-draft is one runDraft { through: "end" } at Skip pace at every Animation speed,
//   a working line, inputs ignored until the recap; the hand-draft beat is unchanged; a save resumed with
//   autoDraft on turns it off and opens the board at the user's pick.
// - FR27: the partner's end of the meter is a word with no number and no bar, on screen and to assistive
//   tech, before and after Propose; FR18's log keeps partnerGap and adds the word; each pick logs its
//   position and tab.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView, FranchiseState, OpinionTradePreview, Position, TradeAnswer, TradeOffer, TradePreview } from "@clipboard-football/shared";
import { sortAvailable } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import { App } from "../src/ui/app";
import * as D from "../src/ui/draftRoom";
import * as S from "../src/ui/screens";
import { readLog } from "../src/ui/storage";
import * as T from "../src/ui/trade";
import { FakeEl, MOTION, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

/** The preview has both teams' values: the partner's are null only with opinions on, which no test here turns on. */
const publicValues = (p: TradePreview | OpinionTradePreview): p is TradePreview & { readonly values: NonNullable<TradePreview["values"]> } => p.values !== null && p.values.partner !== null;

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();
// FR18's log lives in localStorage: an in-memory one for these tests.
const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

afterEach(() => vi.useRealTimers());

const SPECIALISTS: readonly Position[] = ["K", "P"];
/** "1,600": the spec's count format. */
const fmt = (n: number): string => n.toLocaleString("en-US");

// ---------------------------------------------------------------- a bare worker session

function session(): { ask: (req: FranchiseRequest) => FranchiseReply } {
  let last: FromWorker | null = null;
  const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
  return {
    ask: (req) => {
      fs.handle(structuredClone(req));
      const m = last as FromWorker | null;
      if (m === null || m.t !== "franchise") throw new Error(`${req.op}: no reply`);
      return m.res;
    },
  };
}

function reply<O extends FranchiseReply["op"]>(r: FranchiseReply, op: O): Extract<FranchiseReply, { op: O }> {
  if (r.op !== op) throw new Error(`expected ${op}, got ${JSON.stringify(r).slice(0, 300)}`);
  return r as Extract<FranchiseReply, { op: O }>;
}

// ---------------------------------------------------------------- the App with a real session behind it

type Top = { id: string } & Record<string, unknown>;
type Room = Record<string, unknown> & { view: DraftView; preview: { playerId: string; position: Position; name: string } | null | undefined; tab: number; sort: string; beat: unknown; sel: number };

function appOn(o: { reduced?: boolean; speed?: "1x" | "2x" | "skip" } = {}) {
  const g = simGame(1, "away");
  const reduced = o.reduced !== false;
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { ...(reduced ? {} : { reducedMotion: "off" }), ...(o.speed === undefined ? {} : { speed: o.speed }) } });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: ToWorker[] = [];
  const said: string[] = [];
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
    reducedQuery: { matches: reduced },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  // Every live-region message, in order (the app's say writes the polite region).
  const say = (App.prototype as unknown as { say: (t: string) => void }).say;
  (hh.app as unknown as { say: (t: string) => void }).say = function (this: unknown, t: string): void {
    said.push(t);
    say.call(this, t);
  };
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 100_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const pumpOne = (): void => {
    const q = queue.shift();
    if (q !== undefined) fs.handle(structuredClone(q.req), q.id);
  };
  const ev = (k: string): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  const key = (k: string): void => {
    hh.call("onKey", ev(k));
    pump();
  };
  const keyNoReply = (k: string): void => hh.call("onKey", ev(k));
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const fr = (): Record<string, unknown> & { room: Room; record: { save: FranchiseState } } => (hh.app as unknown as { fr: Record<string, unknown> & { room: Room; record: { save: FranchiseState } } }).fr;
  const room = (): Room => fr().room;
  const franchiseReqs = (): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req);
  const reqs = (op: string): FranchiseRequest[] => franchiseReqs().filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const status = (): string => hh.call<string>("roomStatus");
  const live = (): string => (hh.app as unknown as { root: { live: FakeEl } }).root.live.textContent;
  return { hh, app: hh.app, fs, pump, pumpOne, key, keyNoReply, top, fr, room, sent, said, franchiseReqs, reqs, model, frame, status, live, queue };
}
type A = ReturnType<typeof appOn>;

/** F3 with `seed` and `slot`, then the draft: the room opens. */
function startDraft(a: A, seed = 2026, slot = 6): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = seed;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed }, "setupTeams");
  a.pump();
  f.slot = slot;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

/** Loads `save` as Continue does. */
function continueSave(a: A, save: FranchiseState): void {
  a.hh.call("storeFranchise", save);
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save }, "continue");
  a.pump();
}

const tabName = (a: A): string => D.DRAFT_TABS[a.room().tab] as string;
/** Moves the board to `tab` with the arrow keys (Left and Right step the tab strip). */
function toTab(a: A, tab: string): void {
  for (let k = 0; k < 20 && tabName(a) !== tab; k++) a.key("ArrowRight");
  expect(tabName(a)).toBe(tab);
}
/** The status line as it reads by default (the Auto-pick preview): the last action's confirmation cleared. */
function previewLine(a: A): string {
  a.app["status"] = "";
  (a.room() as Record<string, unknown>)["note"] = null;
  return a.status();
}
const userPicks = (v: DraftView) => v.picks.filter((e) => e.teamId === v.userTeam);
/** The board's table rows as drawn: player ids from their row ids, and the rank column. */
function drawnRows(a: A): { ids: string[]; ranks: string[] } {
  const trs = a.frame().querySelectorAll(".board-table tbody tr");
  return { ids: trs.map((tr) => (tr.getAttribute("id") ?? "").replace(/^board-/, "")), ranks: trs.map((tr) => tr.elements[0]?.textContent ?? "") };
}
/** Everything a screen reader or a reader could get from the frame: text and every attribute value. */
const frameWords = (f: FakeEl): string => [f.textContent, ...f.all().flatMap((e) => [...e.attrs.values()])].join("\n");

// ---------------------------------------------------------------- FR25: K and P off the All tab

/** FR25's checks of the All, K and P tabs on the board as it stands. */
function checkTabs(a: A, where: string): void {
  const v = a.room().view;
  toTab(a, "All");
  // The sort line on All names the K and P tabs.
  expect(a.frame().textContent, where).toContain("Kickers and punters are on the K and P tabs.");
  // Its count: availableCount less the available kickers and punters.
  const allCount = v.availableCount - v.user.positions.K.available - v.user.positions.P.available;
  expect(a.frame().textContent, where).toContain(`${fmt(allCount)} available`);
  // For each sort the S key reaches: sortAvailable's order with every K and P removed, ranks 1..n.
  const seenSorts = new Set<string>();
  for (let k = 0; k < 12 && !seenSorts.has(a.room().sort); k++) {
    const sort = a.room().sort;
    seenSorts.add(sort);
    const want = sortAvailable(v.available, sort)
      .filter((p) => !SPECIALISTS.includes(p.position))
      .map((p) => p.id);
    const got = drawnRows(a);
    expect(got.ids, `${where}, All by ${sort}`).toEqual(want);
    expect(got.ranks, `${where}, All by ${sort}`).toEqual(want.map((_, i) => String(i + 1)));
    a.key("s");
  }
  expect(seenSorts.size, "S reaches more than one sort").toBeGreaterThan(1);
  for (let k = 0; k < 12 && a.room().sort !== "overall"; k++) a.key("s");
  expect(a.room().sort).toBe("overall");
  // K and P tabs list exactly that position's available players, with its count.
  for (const pos of SPECIALISTS) {
    toTab(a, pos);
    const want = v.available.filter((p) => p.position === pos).map((p) => p.id);
    expect(drawnRows(a).ids, `${where}, ${pos} tab`).toEqual(want);
    expect(want.length).toBe(v.user.positions[pos].available);
    expect(a.frame().textContent, `${where}, ${pos} tab`).toContain(`${fmt(v.user.positions[pos].available)} available`);
    expect(a.frame().textContent, `${where}, ${pos} tab`).not.toContain("Kickers and punters are on the K and P tabs.");
  }
  toTab(a, "All");
}

describe("FR25: the All tab leaves out kickers and punters; they keep their own tabs", () => {
  it("at the open and mid-draft: All is sortAvailable's order less K and P, ranks with no gaps, its count, the K and P tabs, the sort line", () => {
    const a = appOn();
    startDraft(a);
    // The board opens on All.
    expect(tabName(a)).toBe("All");
    const v = a.room().view;
    expect(v.user.positions.K.available + v.user.positions.P.available, "the pool has kickers and punters").toBeGreaterThan(0);
    checkTabs(a, "open");
    // Mid-draft: a few picks by hand and by Auto-pick, then the same checks on the new board.
    for (const k of ["Enter", "a", "Enter", "a", "a"]) a.key(k);
    expect(a.room().view.userOnClock).toBe(true);
    expect(userPicks(a.room().view).length).toBe(5);
    checkTabs(a, "mid-draft");
  });

  it("the All tab's visible label stays 'All' and its accessible name is 'All but kickers and punters'; the announcement says so", () => {
    const a = appOn();
    startDraft(a);
    const tab = a.frame().querySelectorAll(".tabs .tab")[0] as FakeEl;
    expect(tab.textContent).toBe("All");
    expect(tab.getAttribute("aria-label")).toBe("All but kickers and punters");
    // Sort and Position changes are announced: "All but kickers and punters, sorted by overall, 1,600 available."
    a.key("ArrowRight");
    a.key("ArrowLeft");
    expect(tabName(a)).toBe("All");
    const v = a.room().view;
    const n = v.availableCount - v.user.positions.K.available - v.user.positions.P.available;
    expect(a.live()).toBe(`All but kickers and punters, sorted by overall, ${fmt(n)} available.`);
  });

  it("FR8: a K marked from his own tab is on Targets and counted there; T on All never marks a K or P", () => {
    const a = appOn();
    startDraft(a);
    toTab(a, "K");
    const k = a.room().view.available.find((p) => p.position === "K") as AvailablePlayer;
    a.key("Home");
    a.key("t");
    expect(a.room().view.user.targets).toContain(k.id);
    toTab(a, "Targets");
    expect(drawnRows(a).ids).toContain(k.id);
    expect(a.frame().querySelectorAll(".tabs .tab")[1]?.textContent).toBe(`Targets ${a.room().view.user.targetsAvailable.length}`);
    // On All, T at every reach of the highlight (top, bottom) marks a player who is not a K or P.
    toTab(a, "All");
    for (const k2 of ["Home", "End"]) {
      a.key(k2);
      const before = new Set(a.room().view.user.targets);
      a.key("t");
      const added = a.room().view.user.targets.filter((id) => !before.has(id));
      for (const id of added) expect(SPECIALISTS).not.toContain(a.room().view.available.find((p) => p.id === id)?.position);
    }
  });

  it("A from the All tab: when the preview names a K or P, the status line adds \"He's on the K tab.\" (or P) and A drafts exactly him", () => {
    const a = appOn();
    startDraft(a);
    expect(tabName(a)).toBe("All");
    let found = 0;
    for (let n = 0; n < 60 && found < 2 && !a.room().view.done; n++) {
      if (!a.room().view.userOnClock) break;
      const p = a.room().preview;
      expect(p, `preview at user pick ${n + 1}`).toBeTruthy();
      if (p === null || p === undefined) break;
      const listed = drawnRows(a).ids.includes(p.playerId);
      if (SPECIALISTS.includes(p.position)) {
        expect(listed, "a K or P is never on All").toBe(false);
        expect(previewLine(a)).toContain(`He's on the ${p.position} tab.`);
        found++;
      } else expect(previewLine(a)).not.toMatch(/He's on the [KP] tab\./);
      const made = userPicks(a.room().view).length;
      a.key("a");
      const mine = userPicks(a.room().view);
      expect(mine.length).toBe(made + 1);
      expect(mine.at(-1)?.playerId, `auto-pick ${n + 1}`).toBe(p.playerId);
      expect(tabName(a), "the tab never changes by itself").toBe("All");
    }
    expect(found, "auto-pick named a K or P while the board was on All").toBeGreaterThan(0);
  });

  it("the K tab itself shows no \"He's on the K tab.\" when the preview names a kicker", () => {
    const a = appOn();
    startDraft(a);
    for (let n = 0; n < 60 && a.room().view.userOnClock; n++) {
      const p = a.room().preview;
      if (p !== null && p !== undefined && SPECIALISTS.includes(p.position)) {
        toTab(a, p.position);
        expect(previewLine(a)).toContain(p.name.split(" ").at(-1) as string);
        expect(previewLine(a)).not.toContain("He's on the");
        return;
      }
      a.key("a");
    }
    throw new Error("auto-pick never named a K or P");
  });
});

/**
 * A save in which only a kicker or punter is legal for the user, on the clock: a bare session drafts
 * the user's best legal non-specialist each pick until the legal list holds only K or P.
 */
function onlySpecialistsSave(): FranchiseState {
  const w = session();
  const teams = reply(w.ask({ op: "teams", seed: 2026 }), "teams");
  const userTeam = teams.teams[5]?.id as string;
  reply(w.ask({ op: "create", seed: 2026, userTeam, draftSlot: 6, standouts: true, closeCalls: true }), "opened");
  let v = reply(w.ask({ op: "draftView" }), "draft").view;
  for (let n = 0; n < 4000 && !v.done; n++) {
    if (!v.userOnClock) {
      v = reply(w.ask({ op: "runDraft", through: "nextUserPick" }), "draft").view;
      continue;
    }
    const legal = new Set(v.legal);
    const pick = v.available.find((p) => legal.has(p.id) && !SPECIALISTS.includes(p.position));
    if (pick === undefined) break;
    v = reply(w.ask({ op: "pick", playerId: pick.id }), "draft").view;
  }
  expect(v.done).toBe(false);
  expect(v.userOnClock).toBe(true);
  const legal = v.available.filter((p) => v.legal.includes(p.id));
  expect(legal.length).toBeGreaterThan(0);
  expect(legal.every((p) => SPECIALISTS.includes(p.position)), "only a K or P is legal").toBe(true);
  return reply(w.ask({ op: "save" }), "saved").save;
}

describe("FR25: the only-K-or-P state and the empty All tab", () => {
  it("only a K or P legal: All keeps its rows, each off; the line above the table; the preview's tab hint; A drafts him; the tab stays", () => {
    const save = onlySpecialistsSave();
    const a = appOn();
    continueSave(a, save);
    expect(a.top().id).toBe("draft");
    expect(a.room().view.userOnClock).toBe(true);
    expect(tabName(a)).toBe("All");
    const v = a.room().view;
    const k = v.user.positions.K.legal;
    const p = v.user.positions.P.legal;
    expect(k || p).toBe(true);
    // The All tab keeps its rows, each off with its reason (the Use column's words, C8's table).
    const C8: Record<string, string> = { positionMax: "Full", minimumsReachable: "Need elsewhere", poolCoversMinimums: "Held back", completionExists: "Held back" };
    const trs = a.frame().querySelectorAll(".board-table tbody tr");
    expect(trs.length).toBe(v.availableCount - v.user.positions.K.available - v.user.positions.P.available);
    const byId = new Map(v.available.map((p) => [p.id, p]));
    for (const tr of trs) {
      const pl = byId.get((tr.getAttribute("id") ?? "").replace(/^board-/, "")) as AvailablePlayer;
      expect(pl.legal).toBe(false);
      expect(tr.classes).toContain("off");
      expect(tr.elements.at(-1)?.textContent, pl.id).toBe(C8[pl.blockedBy as string]);
    }
    expect(trs.some((tr) => tr.textContent.includes("Need elsewhere")), "the must-fill rows say Need elsewhere").toBe(true);
    // The line: "You can only draft a kicker or punter now. They're on the K and P tabs." (or just the one that is legal).
    const text = a.frame().textContent;
    if (k && p) expect(text).toContain("You can only draft a kicker or punter now. They're on the K and P tabs.");
    else {
      const [word, tab, other] = k ? ["kicker", "K", "punter"] : ["punter", "P", "kicker"];
      expect(text).toMatch(new RegExp(`You can only draft a ${word} now\\. .*on the ${tab} tab\\.`));
      expect(text).not.toContain(`You can only draft a ${word} or`);
      expect(text).not.toContain(`draft a ${other} now`);
    }
    // Enter on an off row repeats its sentence and drafts nothing.
    const made = userPicks(v).length;
    a.key("Home");
    a.key("Enter");
    expect(userPicks(a.room().view).length).toBe(made);
    expect(a.status()).not.toBe("");
    expect(tabName(a)).toBe("All");
    // The preview names the K or P with the hint, and A drafts him from here.
    const pv = a.room().preview;
    expect(pv).toBeTruthy();
    expect(SPECIALISTS).toContain(pv?.position);
    expect(previewLine(a)).toContain(`He's on the ${pv?.position} tab.`);
    a.key("a");
    expect(a.reqs("autoPick")).toHaveLength(1);
    expect(userPicks(a.room().view).at(-1)?.playerId).toBe(pv?.playerId);
    expect(tabName(a), "the tab never changes by itself").toBe("All");
  });

  it("All with only kickers and punters left in the pool: \"Only kickers and punters are left. They're on the K and P tabs.\"; Enter and T say so; the tab stays", () => {
    const a = appOn();
    startDraft(a);
    // The pool as it would stand with only specialists left (a real draft never gets there: the pool is larger than the picks).
    const v = a.room().view;
    const left = v.available.filter((p) => SPECIALISTS.includes(p.position));
    a.room().view = { ...v, available: left, availableCount: left.length, legal: v.legal.filter((id) => left.some((p) => p.id === id)) } as DraftView;
    expect(a.frame().textContent).toContain("Only kickers and punters are left. They're on the K and P tabs.");
    const made = userPicks(a.room().view).length;
    for (const k of ["Enter", "t"]) {
      a.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      expect(a.status(), k).toContain("Only kickers and punters are left.");
    }
    expect(a.reqs("pick")).toHaveLength(0);
    expect(a.reqs("setTarget")).toHaveLength(0);
    expect(userPicks(a.room().view).length).toBe(made);
    expect(tabName(a)).toBe("All");
  });
});

// ---------------------------------------------------------------- FR10 and FR26: auto-draft at Skip pace

const SPEEDS: { speed: "1x" | "2x" | "skip"; reduced: boolean }[] = [
  { speed: "1x", reduced: false },
  { speed: "2x", reduced: false },
  { speed: "skip", reduced: false },
  { speed: "1x", reduced: true },
  { speed: "2x", reduced: true },
];

describe("FR10 and FR26: auto-draft is one run at Skip pace at every Animation speed", () => {
  for (const s of SPEEDS) {
    it(`${s.speed}${s.reduced ? ", reduced motion" : ""}: the confirm's line, one setAutoDraft, one runDraft to the end, the working line, inputs ignored, then the recap; one save`, () => {
      vi.useFakeTimers();
      const a = appOn({ speed: s.speed, reduced: s.reduced });
      startDraft(a);
      // Whatever beat the open started, open the menu over it (a confirm from the menu drops the beat).
      a.key("Escape");
      expect(a.top().id).toBe("draftMenu");
      a.key("2");
      expect(a.top().id).toBe("draftAutoConfirm");
      // F5c2: the same body line at every speed.
      expect(a.model().body).toEqual(["Targets are taken first when the roster can use them. The draft will finish at once and can't be stopped."]);
      const v0 = a.room().view;
      const n = v0.userPicksTotal - v0.userPicksMade;
      const before = a.franchiseReqs().length;
      a.keyNoReply("1");
      // setAutoDraft { on: true } goes out first; answer it alone.
      expect(a.franchiseReqs().slice(before)).toEqual([{ op: "setAutoDraft", on: true }]);
      a.pumpOne();
      const out = a.franchiseReqs().slice(before + 1);
      expect(out, "exactly one runDraft to the end, no maxPicks").toEqual([{ op: "runDraft", through: "end" }]);
      // The working line in the sheet's place, and its announcement.
      expect(a.top().id).toBe("draft");
      expect(a.frame().textContent).toContain(`Auto-drafting your ${n} picks...`);
      expect(a.said).toContain(`Auto-drafting your ${n} picks.`);
      expect(a.room().beat, "no beat").toBeNull();
      // Keys and pointer do nothing meanwhile, Esc included; time passing reveals nothing.
      const sentBefore = a.sent.length;
      const snap = JSON.stringify({ tab: a.room().tab, sort: a.room().sort, sel: a.room().sel });
      for (const k of ["Escape", "Enter", " ", "a", "A", "t", "s", "c", "p", "ArrowRight", "ArrowDown", "1", "2", "5", "Backspace"]) a.keyNoReply(k);
      for (const b of a.frame().querySelectorAll("button")) b.fire("click");
      for (const tr of a.frame().querySelectorAll("tr")) tr.fire("click");
      vi.advanceTimersByTime(MOTION.draft.revealMaxMs * 2);
      expect(a.sent.length, "nothing sent while auto-drafting").toBe(sentBefore);
      expect(a.top().id).toBe("draft");
      expect(JSON.stringify({ tab: a.room().tab, sort: a.room().sort, sel: a.room().sel })).toBe(snap);
      expect(a.room().beat).toBeNull();
      expect(a.frame().textContent).toContain(`Auto-drafting your ${n} picks...`);
      // The reply: the recap, its line, its announcement; one save after it.
      a.pumpOne();
      a.pump();
      vi.advanceTimersByTime(MOTION.draft.revealMaxMs * 2);
      a.pump();
      expect(a.top().id).toBe("draftRecap");
      expect(a.frame().textContent).toContain(`${n} of your picks were auto-drafted.`);
      expect(a.said).toContain(`Draft complete. ${n} of your picks were auto-drafted.`);
      const after = a.franchiseReqs().slice(before);
      expect(after.filter((r) => r.op === "runDraft")).toHaveLength(1);
      expect(after.filter((r) => r.op === "save")).toHaveLength(1);
      expect(after.findIndex((r) => r.op === "save")).toBeGreaterThan(after.findIndex((r) => r.op === "runDraft"));
      expect(a.room().view.done).toBe(true);
    });
  }

  it("the auto-drafted draft equals the core's auto-draft for the same seed and slot", () => {
    const a = appOn({ speed: "1x", reduced: false });
    vi.useFakeTimers();
    startDraft(a, 77, 3);
    a.key("Escape");
    a.key("2");
    a.key("1");
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs * 2);
    a.pump();
    expect(a.top().id).toBe("draftRecap");
    const create = a.reqs("create")[0] as Extract<FranchiseRequest, { op: "create" }>;
    expect(create).toMatchObject({ seed: 77, draftSlot: 3 });
    // The core alone: the same create, auto-draft on, run to the end.
    const w = session();
    reply(w.ask(create), "opened");
    reply(w.ask({ op: "setAutoDraft", on: true }), "draft");
    reply(w.ask({ op: "runDraft", through: "end" }), "draft");
    const core = reply(w.ask({ op: "save" }), "saved").save;
    expect(a.fr().record.save.draft.picks).toEqual(core.draft.picks);
    expect(a.fr().record.save.rosters).toEqual(core.rosters);
  });

  it("FR26: F5b has one form: no 'Auto-drafting your picks too' header, no 'Stop at my next pick' row, in any state", () => {
    for (const paused of [false, true]) for (const auto of [false, true]) {
      const m = (S.draftFeedScreen as (o: { paused: boolean; auto?: boolean }) => S.ScreenModel)({ paused, auto });
      const t = JSON.stringify(m);
      expect(t).not.toContain("Auto-drafting your picks too");
      expect(t).not.toContain("Stop at my next pick");
      expect(m.rows.map((r) => r.label)).toEqual(["Skip to my pick", paused ? "Resume" : "Pause", "Menu"]);
    }
    // And on screen: during a hand-draft beat and while auto-drafting.
    vi.useFakeTimers();
    const a = appOn({ speed: "1x", reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Enter");
    expect(a.room().beat).not.toBeNull();
    const seen = [frameWords(a.frame()), JSON.stringify(a.model())];
    a.key("Escape");
    a.key("2");
    a.keyNoReply("1");
    a.pumpOne();
    seen.push(frameWords(a.frame()), JSON.stringify(a.model()));
    for (const w of seen) {
      expect(w).not.toContain("Auto-drafting your picks too");
      expect(w).not.toContain("Stop at my next pick");
      expect(w).not.toMatch(/Space stops it/);
    }
  });

  for (const speed of ["1x", "2x", "skip"] as const) {
    it(`FR26: the hand-draft Picks in beat at ${speed} still times as FR9 says, Space ends it`, () => {
      vi.useFakeTimers();
      const a = appOn({ speed, reduced: false });
      const max = MOTION.draft.revealMaxMs;
      startDraft(a);
      vi.advanceTimersByTime(max);
      a.pump();
      expect(a.room().view.userOnClock).toBe(true);
      a.key("Enter");
      if (speed === "skip") {
        expect(a.room().beat, "no beat at Skip").toBeNull();
        expect(a.room().view.userOnClock).toBe(true);
        return;
      }
      expect(a.room().beat, "a beat between hand picks").not.toBeNull();
      const limit = speed === "1x" ? max : max / 2;
      vi.advanceTimersByTime(limit);
      a.pump();
      expect(a.room().beat, `ended within ${limit} ms`).toBeNull();
      expect(a.room().view.userOnClock).toBe(true);
      // Space ends the next one at once.
      a.key("Enter");
      expect(a.room().beat).not.toBeNull();
      a.key(" ");
      a.pump();
      expect(a.room().beat).toBeNull();
      expect(a.reqs("setAutoDraft")).toHaveLength(0);
    });
  }

  it("FR26: resuming a save with autoDraft on sends setAutoDraft { on: false }, never runs to the end, and opens the board live at the user's pick with its line", () => {
    // A save that caught auto-draft between its two requests: on, not run.
    const w = session();
    const teams = reply(w.ask({ op: "teams", seed: 2026 }), "teams");
    reply(w.ask({ op: "create", seed: 2026, userTeam: teams.teams[5]?.id as string, draftSlot: 6, standouts: true, closeCalls: true }), "opened");
    for (let k = 0; k < 3; k++) {
      const v = reply(w.ask({ op: "runDraft", through: "nextUserPick" }), "draft").view;
      if (v.userOnClock) reply(w.ask({ op: "autoPick" }), "draft");
    }
    reply(w.ask({ op: "setAutoDraft", on: true }), "draft");
    const save = reply(w.ask({ op: "save" }), "saved").save;
    expect(save.draft.autoDraft).toBe(true);
    const userPicksSaved = save.draft.picks.filter((p) => save.draft.slots[p.overallPick - 1] === save.settings.userTeam).length;
    expect(userPicksSaved).toBeGreaterThan(0);

    const a = appOn({ speed: "1x", reduced: true });
    continueSave(a, save);
    const r = a.franchiseReqs();
    const off = r.findIndex((x) => x.op === "setAutoDraft" && (x as { on: boolean }).on === false);
    expect(off, "setAutoDraft { on: false } sent").toBeGreaterThanOrEqual(0);
    expect(r.filter((x) => x.op === "setAutoDraft" && (x as { on: boolean }).on === true)).toHaveLength(0);
    expect(r.filter((x) => x.op === "runDraft" && (x as { through?: string }).through === "end")).toHaveLength(0);
    expect(r.filter((x) => x.op === "autoPick")).toHaveLength(0);
    expect(a.top().id).toBe("draft");
    const v = a.room().view;
    expect(v.autoDraft).toBe(false);
    expect(v.userOnClock).toBe(true);
    // No user pick was made for him on the way back.
    expect(userPicks(v).length).toBe(userPicksSaved);
    expect(a.status()).toContain("Auto-draft didn't finish. You're on the clock.");
    // The board is live: Enter drafts.
    a.key("Enter");
    expect(userPicks(a.room().view).length).toBe(userPicksSaved + 1);
  });
});

// ---------------------------------------------------------------- FR27: the partner's end of the meter

/** From the main menu: a new franchise for seed 2026, auto-drafted, then the hub. */
function toHub(a: A): void {
  startDraft(a);
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top().id).toBe("draftRecap");
  a.key("1");
  // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
  expect(a.top().id).toBe("pickGuy");
  a.key("Escape");
  expect(a.top().id).toBe("hub");
}

interface Front {
  offer: T.OfferDraft;
  side: T.TradeSide;
  unit: Record<T.TradeSide, number>;
  sel: Record<T.TradeSide, number>;
  preview: TradePreview | null;
}
function highlight(a: A, t: Front, side: T.TradeSide, playerId: string): void {
  if (t.side !== side) a.key("ArrowRight");
  expect(t.side).toBe(side);
  for (let u = 0; u < 3; u++) {
    const lines = a.hh.call<T.TradeLine[]>("tradeSideLines", t, side);
    const i = lines.findIndex((l) => l.p.id === playerId);
    if (i >= 0) {
      a.key("Home");
      for (let k = 0; k < i; k++) a.key("ArrowDown");
      return;
    }
    a.key("u");
  }
  throw new Error(`no line for ${playerId}`);
}
/** Builds `offer` on screen from the trade screen: the partner from the list, then each player. */
function build(a: A, offer: TradeOffer): Front {
  if (a.top().id !== "tradePartner") a.key("p");
  expect(a.top().id).toBe("tradePartner");
  const order = a.hh.call<{ teamId: string }[]>("partnerOrder");
  const i = order.findIndex((x) => x.teamId === offer.partner);
  a.key("Home");
  for (let k = 0; k < i; k++) a.key("ArrowDown");
  a.key("Enter");
  const t = a.top()["t"] as Front;
  for (const id of offer.give) {
    highlight(a, t, "user", id);
    a.key("Enter");
  }
  for (const id of offer.get) {
    highlight(a, t, "partner", id);
    a.key("Enter");
  }
  expect(t.offer.give).toEqual(offer.give);
  expect(t.offer.get).toEqual(offer.get);
  return t;
}
/** Empties the offer on screen, each player by Enter on his line. */
function clearOffer(a: A, t: Front): void {
  for (const id of [...t.offer.give]) {
    highlight(a, t, "user", id);
    a.key("Enter");
  }
  for (const id of [...t.offer.get]) {
    highlight(a, t, "partner", id);
    a.key("Enter");
  }
  expect(t.offer.give).toEqual([]);
  expect(t.offer.get).toEqual([]);
}
const userOf = (a: A): string => (a.fr()["stored"] as { team: { id: string } }).team.id;
function askerOn(a: A): (r: FranchiseRequest) => FranchiseReply {
  const w = session();
  w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
  return w.ask;
}
/** Rounded to one decimal as the spec rounds the partner's gap. */
const r1 = (g: number): number => Math.round(g * 10) / 10;
const wordFor = (g: number): string => (r1(g) > 0 ? "They gain" : r1(g) < 0 ? "They lose" : "No change");
/** The spoken form F10 gives the user's change: "minus 1.8", "plus 3.4". */
const spoken = (g: number): string => `${r1(g) < 0 ? "minus" : "plus"} ${Math.abs(r1(g)).toFixed(1)}`;
/** The partner's gap as a figure, with or without its sign, matched as a whole number token. */
function figureRe(g: number): RegExp {
  const abs = Math.abs(r1(g)).toFixed(1).replace(".", "\\.");
  return new RegExp(`(?<![\\d.])[-+−]?${abs}(?![\\d])`);
}

interface Sweep {
  readonly offer: TradeOffer;
  readonly preview: TradePreview;
}
/** A seeded sweep of one-for-one offers with values set, covering a rounded partner gap above, below and at 0.0 where the model gives one. */
function sweep(ask: (r: FranchiseRequest) => FranchiseReply, user: string): Sweep[] {
  const mine = reply(ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
  const out: Sweep[] = [];
  const have = new Set<string>();
  for (const t of reply(ask({ op: "leagueSummaries" }), "leagueSummaries").summaries) {
    if (t.teamId === user) continue;
    for (const [pos, ps] of Object.entries(mine.positions)) {
      const theirs = t.positions[pos as keyof typeof t.positions].players;
      const pairs = [
        [ps.players[0], theirs[theirs.length - 1]],
        [ps.players[ps.players.length - 1], theirs[0]],
        [ps.players[ps.players.length - 1], theirs[theirs.length - 1]],
      ] as const;
      for (const [g, w] of pairs) {
        if (g === undefined || w === undefined) continue;
        const offer = { partner: t.teamId, give: [g.id], get: [w.id] };
        const preview = reply(ask({ op: "evaluateTrade", offer }), "trade").preview;
        if (!publicValues(preview)) continue;
        const cls = wordFor(preview.values.partner.gap);
        if (have.has(cls)) continue;
        have.add(cls);
        out.push({ offer, preview });
        if (have.size === 3) return out;
      }
    }
  }
  return out;
}

/** FR27 on the frame as drawn for `t`'s preview. */
function checkMeter(a: A, t: Front, where: string): void {
  const v = t.preview?.values;
  expect(v, where).toBeTruthy();
  if (v === null || v === undefined) return;
  const nick = a.hh.call<string>("seasonNick", t.offer.partner);
  const f = a.frame();
  const meter = f.querySelector(".trade-meter") as FakeEl;
  expect(meter, where).not.toBeNull();
  const word = wordFor(v.partner.gap);
  // The partner's end: his nickname and exactly the word.
  expect(meter.textContent, where).toContain(word);
  expect(meter.textContent, where).toContain(nick);
  for (const other of ["They gain", "They lose", "No change"].filter((x) => x !== word)) expect(meter.textContent, where).not.toContain(other);
  // The accessible name (F10): "Change in roster value. You: minus 1.8. Comets: they gain."
  // (The spec gives no spoken form for a change that rounds to 0.0; there only the rest is pinned.)
  if (r1(v.user.gap) !== 0) expect(meter.getAttribute("aria-label"), where).toBe(`Change in roster value. You: ${spoken(v.user.gap)}. ${nick}: ${word.toLowerCase()}.`);
  else expect(meter.getAttribute("aria-label"), where).toMatch(new RegExp(`^Change in roster value\\. You: [a-z0-9. ]+\\. ${nick}: ${word.toLowerCase()}\\.$`));
  // One bar, the user's: no partner bar or track.
  expect(meter.querySelectorAll(".meter-fill").length, where).toBe(1);
  const bars = meter.all().filter((e) => e.classes.some((c) => /bar|track/.test(c)));
  expect(bars.filter((e) => e.classes.some((c) => /partner|their|them/.test(c))), where).toHaveLength(0);
  expect(meter.all().filter((e) => e.classes.some((c) => /(^|-)bar$/.test(c))).length, where).toBeLessThanOrEqual(1);
  // The partner's figure in no text, title, aria-* or data-* attribute, unless it is also the user's own figure.
  const userFig = Math.abs(r1(v.user.gap)).toFixed(1);
  const partnerFig = Math.abs(r1(v.partner.gap)).toFixed(1);
  if (userFig !== partnerFig && partnerFig !== "0.0") {
    const hidden = [f.textContent, ...f.all().flatMap((e) => [...e.attrs.entries()].filter(([k]) => k === "title" || k.startsWith("aria-") || k.startsWith("data-")).map(([, x]) => x))];
    for (const s of hidden) expect(s, `${where}: partner figure ${partnerFig}`).not.toMatch(figureRe(v.partner.gap));
  }
  // The strongest form: the frame is the same whatever the partner's gap, so long as its word is.
  const real = v.partner.gap;
  const sign = r1(real) > 0 ? 1 : r1(real) < 0 ? -1 : 0;
  const words0 = frameWords(a.frame());
  for (const alt of sign === 0 ? [0.04, -0.04, 0] : [sign * 0.37, sign * 7.9, sign * 2.0]) {
    (v.partner as { gap: number }).gap = alt;
    expect(frameWords(a.frame()), `${where}: partner gap ${alt} changes the screen`).toBe(words0);
  }
  (v.partner as { gap: number }).gap = real;
}

describe("FR27: the partner's end of the meter is a word, with no number and no bar", () => {
  it("a seeded sweep: the word by the rounded sign, no partner figure or bar on screen or in aria, the accessible name; the screen is the same whatever the partner's gap", () => {
    const a = appOn();
    toHub(a);
    const ask = askerOn(a);
    const offers = sweep(ask, userOf(a));
    const classes = new Set(offers.map((o) => wordFor((o.preview.values as NonNullable<TradePreview["values"]>).partner.gap)));
    expect(classes.has("They gain"), "a gain in the sweep").toBe(true);
    expect(classes.has("They lose"), "a loss in the sweep").toBe(true);
    a.key("5");
    for (const o of offers) {
      const t = build(a, o.offer);
      expect(t.preview?.values?.partner.gap).toBe(o.preview.values?.partner.gap);
      checkMeter(a, t, `${o.offer.give[0]} for ${o.offer.get[0]}`);
      clearOffer(a, t);
    }
    // A partner gap that rounds to 0.0 reads "No change" (and +0.04 is "No change", as the spec's example).
    if (!classes.has("No change")) {
      const o = offers[0] as Sweep;
      const t = build(a, o.offer);
      const v = t.preview?.values as NonNullable<TradePreview["values"]>;
      for (const g of [0.04, -0.04, 0]) {
        (v.partner as { gap: number }).gap = g;
        checkMeter(a, t, `patched partner gap ${g}`);
      }
    }
  });

  it("the user's bar alone scales by trade.meterMax; past the scale it fills its half and no more", () => {
    const a = appOn();
    toHub(a);
    const ask = askerOn(a);
    const o = sweep(ask, userOf(a))[0] as Sweep;
    a.key("5");
    build(a, o.offer);
    const u = Math.abs(o.preview.values?.user.gap ?? 0);
    const fills = (max: number): string[] => {
      a.app["motion"] = { ...MOTION, trade: { ...(MOTION as unknown as { trade: object }).trade, meterMax: max } };
      return a.frame().querySelectorAll(".meter-fill").map((e) => e.style["width"] ?? "");
    };
    const big = Math.max(u, 0.5) * 4;
    expect(fills(big)).toEqual([`${Math.round((u / big) * 100)}%`]);
    expect(fills(big * 2)).toEqual([`${Math.round((u / (big * 2)) * 100)}%`]);
    if (u >= 0.05) expect(fills(0.001)).toEqual(["100%"]);
  });

  it("after Propose: the accepted and valueTooLow sentences are exactly F10's with no number; no live message carries the partner's gap; FR18 logs partnerGap and the word", () => {
    store.clear();
    const a = appOn();
    toHub(a);
    const ask = askerOn(a);
    const user = userOf(a);
    /** One-for-one offers answered `code`, first found. */
    const find = (code: TradeAnswer["code"]): { offer: TradeOffer; preview: TradePreview } | null => {
      const mine = reply(ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
      for (const t of reply(ask({ op: "leagueSummaries" }), "leagueSummaries").summaries) {
        if (t.teamId === user) continue;
        for (const [pos, ps] of Object.entries(mine.positions)) {
          const theirs = t.positions[pos as keyof typeof t.positions].players;
          for (const [g, w] of [
            [ps.players[0], theirs[theirs.length - 1]],
            [ps.players[ps.players.length - 1], theirs[0]],
          ] as const) {
            if (g === undefined || w === undefined) continue;
            const offer = { partner: t.teamId, give: [g.id], get: [w.id] };
            const preview = reply(ask({ op: "evaluateTrade", offer }), "trade").preview;
            if (preview.answer.code === code && publicValues(preview)) return { offer, preview };
          }
        }
      }
      return null;
    };
    const no = find("valueTooLow");
    const yes = find("accepted");
    expect(no, "a valueTooLow offer").not.toBeNull();
    expect(yes, "an accepted offer").not.toBeNull();
    a.key("5");
    const cases = [
      { c: no as Sweep, lines: (nick: string) => [`The ${nick} say no.`, "It doesn't add enough value for them."] },
      { c: yes as Sweep, lines: (nick: string) => [`The ${nick} accept.`, "Their roster value rises. The trade is made."] },
    ];
    for (const { c, lines } of cases) {
      const nick = a.hh.call<string>("seasonNick", c.offer.partner);
      const t = build(a, c.offer);
      const word = wordFor(t.preview?.values?.partner.gap as number);
      const pg = t.preview?.values?.partner.gap as number;
      const ug = t.preview?.values?.user.gap as number;
      const said0 = a.said.length;
      a.key(" ");
      const text = a.frame().textContent;
      for (const l of lines(nick)) expect(text).toContain(l);
      // The two sentences carry no number.
      for (const l of lines(nick)) expect(l).not.toMatch(/\d/);
      // The answer area: no "rises by", no "would change by".
      expect(text).not.toMatch(/rises by|would change by|changes by/);
      if (Math.abs(r1(pg)).toFixed(1) !== Math.abs(r1(ug)).toFixed(1)) expect(text, "partner figure after the answer").not.toMatch(figureRe(pg));
      // Live region: the answer is announced; no message carries the partner's gap.
      const msgs = a.said.slice(said0);
      expect(msgs.join(" ")).toContain(lines(nick)[0] as string);
      for (const m of msgs) {
        expect(m).not.toMatch(/rises by|would change by/);
        if (Math.abs(r1(pg)).toFixed(1) !== "0.0") expect(m, `live: ${m}`).not.toMatch(figureRe(pg));
      }
      // FR18: the offer's log entry keeps partnerGap (logged, never shown) and adds the meter's word.
      const e = readLog()?.trades?.filter((x) => x.event === "offer").at(-1) as Record<string, unknown> | undefined;
      expect(e, "an offer entry").toBeDefined();
      expect(e?.["partnerGap"]).toBe(pg);
      expect(Object.values(e ?? {}), "the word the meter showed").toContain(word);
      if (c === no) clearOffer(a, t);
    }
  });
});

// ---------------------------------------------------------------- FR18: each pick logs its position and tab

describe("FR18: each of the user's picks logs his position and the tab open then", () => {
  it("a hand pick from All, a K by hand from the K tab, an Auto-pick, then auto-drafted picks: each with its position and tab", () => {
    store.clear();
    const a = appOn();
    startDraft(a, 2026, 2);
    a.key("Enter");
    toTab(a, "K");
    a.key("Home");
    a.key("Enter");
    toTab(a, "All");
    a.key("a");
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    const v = a.room().view;
    const mine = userPicks(v);
    const d = readLog()?.drafts?.at(-1);
    expect(d?.picks.length).toBe(mine.length);
    const byPick = new Map(mine.map((e) => [e.overallPick, e]));
    for (const p of d?.picks ?? []) {
      const e = byPick.get(p.overallPick);
      expect(p.position, `pick ${p.overallPick}`).toBe(e?.position);
      expect(typeof p.tab, `pick ${p.overallPick} tab`).toBe("string");
    }
    const [first, second, third] = d?.picks ?? [];
    expect(first).toMatchObject({ by: "hand", tab: "All" });
    expect(SPECIALISTS).not.toContain(first?.position);
    expect(second).toMatchObject({ by: "hand", tab: "K", position: "K" });
    expect(third).toMatchObject({ by: "autoPick", tab: "All" });
    expect(d?.picks.slice(3).every((p) => p.by === "autoDraft")).toBe(true);
  });
});

// ---------------------------------------------------------------- re-check after 7996844

describe("re-check after 7996844: the sort line's sentences, auto-draft over a pick still out, FR27 through the full render", () => {
  it("F5 sort line: 'Sorted by Overall.' is its own sentence; on All the K/P note follows as a separate sentence; other tabs have no note", () => {
    // Spec F5: 'Sort line: "Sorted by Overall" in type.small ... On All, with K and P left out, the sort
    // line adds "Kickers and punters are on the K and P tabs." ... after "Sorted by Overall".'
    const a = appOn();
    startDraft(a);
    const sortLine = (): string => (a.frame().querySelector(".board-head") as FakeEl).textContent;
    expect(tabName(a)).toBe("All");
    expect(sortLine()).toMatch(/^Sorted by Overall\. Kickers and punters are on the K and P tabs\.(?=\d)/);
    // Another sort on All: the same two sentences.
    a.key("s");
    expect(a.room().sort).not.toBe("overall");
    expect(sortLine()).toMatch(/^Sorted by [A-Z][a-z]+(?: [a-z]+)*\. Kickers and punters are on the K and P tabs\.(?=\d)/);
    for (let k = 0; k < 12 && a.room().sort !== "overall"; k++) a.key("s");
    for (const tab of ["Targets", "QB", "K", "P"]) {
      toTab(a, tab);
      expect(sortLine(), tab).toMatch(/^Sorted by Overall\.(?=\d)/);
      expect(sortLine(), tab).not.toContain("Kickers and punters");
    }
  });

  for (const how of ["Enter", "a"] as const) {
    it(`FR10/FR26: auto-draft confirmed while a ${how === "Enter" ? "hand pick" : "Auto-pick"}'s reply is out: the sheet's line, never "You drafted", one setAutoDraft, one runDraft, one save`, () => {
      const a = appOn();
      startDraft(a);
      const v0 = a.room().view;
      const n = v0.userPicksTotal - v0.userPicksMade;
      const before = a.franchiseReqs().length;
      a.keyNoReply(how);
      expect(a.franchiseReqs().slice(before).map((r) => r.op)).toEqual([how === "Enter" ? "pick" : "autoPick"]);
      a.keyNoReply("Escape");
      expect(a.top().id).toBe("draftMenu");
      a.keyNoReply("2");
      expect(a.top().id).toBe("draftAutoConfirm");
      a.keyNoReply("1");
      expect(a.top().id).toBe("draft");
      const working = `Auto-drafting your ${n} picks...`;
      expect(a.frame().textContent).toContain(working);
      // The pick's reply lands: no drafted line, no save of its own; the sheet's line holds.
      a.pumpOne();
      expect(a.frame().textContent).toContain(working);
      expect(a.frame().textContent).not.toContain("You drafted");
      expect(a.status()).not.toContain("You drafted");
      expect(a.said.some((m) => m.startsWith("You drafted"))).toBe(false);
      // The rest, one request at a time, with the line checked between.
      for (let k = 0; k < 20 && a.queue.length > 0; k++) {
        if (a.top().id === "draft") {
          expect(a.frame().textContent).toContain(working);
          expect(a.frame().textContent).not.toContain("You drafted");
        }
        a.pumpOne();
      }
      expect(a.top().id).toBe("draftRecap");
      const after = a.franchiseReqs().slice(before);
      expect(after.filter((r) => r.op === "setAutoDraft")).toEqual([{ op: "setAutoDraft", on: true }]);
      expect(after.filter((r) => r.op === "runDraft")).toEqual([{ op: "runDraft", through: "end" }]);
      expect(after.filter((r) => r.op === "save"), "one save, after the run").toHaveLength(1);
      expect(after.findIndex((r) => r.op === "save")).toBeGreaterThan(after.findIndex((r) => r.op === "runDraft"));
      const v = a.room().view;
      expect(v.done).toBe(true);
      // The pick that was out was made (by hand or Auto-pick), the rest auto-drafted; the recap says how many.
      const autos = userPicks(v).filter((e) => e.by !== "user").length;
      expect(userPicks(v)).toHaveLength(v.userPicksTotal);
      expect(a.frame().textContent).toMatch(/\d+ of your picks were auto-drafted\./);
      if (how === "Enter") expect(a.frame().textContent).toContain(`${autos} of your picks were auto-drafted.`);
      // The stored record is the run's.
      expect(a.fr().record.save.draft.picks).toHaveLength(v.picks.length);
    });
  }

  it("FR27 through the full render (the trade line revealed on every build): the menu as drawn carries no partner figure and does not change with his gap", () => {
    const a = appOn();
    toHub(a);
    const ask = askerOn(a);
    const offers = sweep(ask, userOf(a));
    a.key("5");
    // The App's own render from here on: renderMenu with its scroll placement (placeTradeScroll, revealTradeLine).
    // (render's own first lines touch document.documentElement, which the fake DOM lacks: renderMenu is the menu path it takes.)
    const renderMenu = (App.prototype as unknown as { renderMenu: () => void }).renderMenu;
    Object.assign(a.app, { menuShown: null, tabFocus: false, revealPending: false, revealedScreen: null, menuArt: new FakeEl("canvas"), menuFieldWidth: null });
    (a.app as unknown as { render: () => void }).render = function (this: unknown): void {
      renderMenu.call(this);
    };
    const menu = (a.app as unknown as { root: { menu: FakeEl } }).root.menu;
    const drawn = (): string => [frameWords(menu), (a.app as unknown as { root: { live: FakeEl } }).root.live.textContent].join("\n");
    for (const o of offers) {
      const t = build(a, o.offer);
      const v = t.preview?.values as NonNullable<TradePreview["values"]>;
      const pf = Math.abs(r1(v.partner.gap)).toFixed(1);
      // Move the cursor down each roster so the line is revealed on each build.
      for (const side of ["user", "partner"] as const) {
        if (t.side !== side) a.key("ArrowRight");
        for (let k = 0; k < 25; k++) {
          a.key("ArrowDown");
          if (pf !== "0.0" && pf !== Math.abs(r1(v.user.gap)).toFixed(1)) expect(frameWords(menu), `${side} line ${k}`).not.toMatch(figureRe(v.partner.gap));
        }
      }
      const meter = menu.querySelector(".trade-meter") as FakeEl;
      expect(meter.textContent).toContain(wordFor(v.partner.gap));
      expect(meter.querySelectorAll(".meter-fill")).toHaveLength(1);
      const words0 = drawn();
      const real = v.partner.gap;
      const sign = Math.sign(r1(real));
      for (const alt of sign === 0 ? [0.04, -0.04] : [sign * 0.37, sign * 7.9]) {
        (v.partner as { gap: number }).gap = alt;
        a.hh.call("render");
        expect(drawn(), `partner gap ${alt}`).toBe(words0);
      }
      (v.partner as { gap: number }).gap = real;
      a.hh.call("render");
      clearOffer(a, t);
    }
  });
});
