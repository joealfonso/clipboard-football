// F10's touch and pointer requirements on the trade screen that trade-screen.test.ts does not cover:
// a tap takes exactly the player under it (two rows in a row; after the unit, the side, the partner or
// an accepted trade changes what is under the finger; after a scroll by hand), leaving and reopening
// leaves no held row and no scroll, a desktop's scrolling roster list holds the row itself first, and a
// phone's page stays on the answer to Propose through the replies after it. The App against a real FranchiseSession, rows laid out by hand.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, TradeOffer } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, ToWorker } from "../src/engine/protocol";
import type * as S from "../src/ui/screens";
import type * as T from "../src/ui/trade";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();
const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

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
  const ev = (k: string, shift = false): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: shift, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  const key = (k: string): void => {
    hh.call("onKey", ev(k));
    pump();
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const fr = (): Record<string, unknown> & { record: { save: FranchiseState } } => (hh.app as unknown as { fr: Record<string, unknown> & { record: { save: FranchiseState } } }).fr;
  const reqs = (op: string): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req).filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const frameText = (): string => hh.call<FakeEl>("menuFrame").textContent;
  return { hh, app: hh.app, pump, key, top, fr, reqs, model, frameText, sent };
}

/** From the main menu: a new franchise for seed 2026, auto-drafted, then the hub. */
function toHub(a: ReturnType<typeof seasonApp>): void {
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
  a.key("1");
  // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
  expect(a.top().id).toBe("pickGuy");
  a.key("Escape");
  expect(a.top().id).toBe("hub");
}

interface Front {
  offer: T.OfferDraft;
  side: T.TradeSide;
  preview: unknown;
  hold?: unknown;
}

const HEAD = 100;
const ROW = 44;
const LEGEND = 100;
const TH = 40;
/** A desktop's own scrolling list: the table head and eight rows. */
const LIST = TH + 8 * ROW;
/** Where the answer to Propose sits down the page. */
const ANSWER = 60;

/**
 * A new franchise on the trade screen, on a phone or a desktop window 600 px tall. The offer above the
 * roster grows by 60 px a player and 60 more with the preview; the page is the only scroller, unless
 * `ownList`: then each roster list scrolls itself too, under its table head.
 */
function live(phone: boolean, ownList = false) {
  store.clear();
  const a = seasonApp();
  toHub(a);
  a.key("5");
  a.key("Enter");
  expect(a.top().id).toBe("trade");
  const menu = (a.app as unknown as { root: { menu: FakeEl } }).root.menu;
  menu.clientHeight = 600;
  const front = (): Front => a.top()["t"] as Front;
  const lay = (): void => {
    const t = a.top()["t"] as Front | undefined;
    if (t === undefined) return;
    const frame = menu.elements[0] as FakeEl;
    const above = HEAD + (t.offer.give.length + t.offer.get.length) * 60 + (t.preview == null ? 0 : 60);
    const place = (e: FakeEl, y: () => number, height: number): void =>
      void Object.assign(e, { offsetHeight: height, getBoundingClientRect: () => ({ left: 0, right: 0, width: 0, top: y(), bottom: y() + height, height }) });
    const th = ownList ? TH : 0;
    frame.querySelectorAll(".trade-scroll").forEach((s) => {
      s.clientHeight = ownList ? LIST : 1e6;
      Object.assign(s.querySelector("thead") as FakeEl, { offsetHeight: th });
      s.querySelectorAll("tbody tr").forEach((r, i) => {
        place(r, () => above + th + i * ROW - menu.scrollTop - s.scrollTop, ROW);
        Object.assign(r, { offsetTop: th + i * ROW });
      });
    });
    const answer = frame.querySelector(".trade-answer");
    if (answer !== null) place(answer, () => ANSWER - menu.scrollTop, 80);
    const legend = frame.querySelector(".key-legend") as FakeEl;
    legend.style["position"] = "sticky";
    place(legend, () => 500, LEGEND);
  };
  const render = (): void => {
    if (a.top().id !== "trade") return;
    a.hh.call("captureTradeScroll");
    menu.replaceChildren(a.hh.call<FakeEl>("menuFrame"));
    lay();
    a.hh.call("revealHighlight");
    a.hh.call("placeTradeScroll");
    a.hh.call("revealTradeLine");
    a.hh.call("revealTradeAnswer");
  };
  Object.assign(a.app, { render, phone: () => phone });
  render();
  /** The rows of the roster on show (the focused side's on a phone). */
  const rows = (): FakeEl[] => menu.querySelectorAll(".trade-scroll")[0]?.querySelectorAll("tbody tr") as FakeEl[];
  const idOf = (i: number): string => (rows()[i]?.getAttribute("id") ?? "").replace(/^tr-(user|partner)-/, "");
  const topOf = (i: number): number => (rows()[i] as FakeEl).getBoundingClientRect().top;
  /** A tap at a point of the screen: it reaches whichever row is under it. */
  const tapAt = (y: number, at: number): void => {
    const row = rows().find((r) => r.getBoundingClientRect().top <= y && y < r.getBoundingClientRect().bottom);
    expect(row, `a row at ${y}`).toBeDefined();
    row?.fire("click", { clientX: 50, clientY: y, timeStamp: at });
    a.pump();
  };
  return { a, menu, front, rows, idOf, topOf, tapAt };
}

const both = (s: ReturnType<typeof live>): string[] => [...s.front().offer.give, ...s.front().offer.get];

describe.each([
  ["a phone", true],
  ["a desktop window", false],
])("F10 taps on %s: the tapped player and no other", (_name, phone) => {
  it("two quick taps on two different rows add both of them", () => {
    const s = live(phone);
    const [first, second] = [s.idOf(2), s.idOf(3)];
    s.tapAt(s.topOf(2) + 10, 1000);
    s.tapAt(s.topOf(3) + 10, 1150);
    expect(both(s)).toEqual([first, second]);
  });

  it("after a tap, the unit key: a quick tap at the same point takes the player now shown there", () => {
    const s = live(phone);
    const first = s.idOf(2);
    const y = s.topOf(2) + 10;
    s.tapAt(y, 1000);
    s.a.key("u");
    const shown = s.rows().findIndex((r) => r.getBoundingClientRect().top <= y && y < r.getBoundingClientRect().bottom);
    const other = s.idOf(shown);
    expect(other).not.toBe(first);
    s.tapAt(y, 1200);
    expect(both(s)).toEqual([first, other]);
  });

  it("after a tap, the other side: a quick tap at the same point takes that side's player", () => {
    const s = live(phone);
    const y = s.topOf(2) + 10;
    s.tapAt(y, 1000);
    s.a.key("Tab");
    expect(s.front().side).toBe("partner");
    // A phone shows one roster at a time; this layout puts the desktop's two side by side, so tap its own column.
    const column = s.menu.querySelectorAll(".trade-scroll").find((c) => c.dataset["side"] === "partner") as FakeEl;
    const row = column.querySelectorAll("tbody tr").find((r) => r.getBoundingClientRect().top <= y && y < r.getBoundingClientRect().bottom) as FakeEl;
    const id = (row.getAttribute("id") ?? "").replace("tr-partner-", "");
    row.fire("click", { clientX: 50, clientY: y, timeStamp: 1200 });
    s.a.pump();
    expect(s.front().offer.get).toEqual([id]);
    expect(s.front().offer.give).toHaveLength(1);
  });

  it("after a new partner, a tap takes his player and the old row is not held", () => {
    const s = live(phone);
    s.a.key("Tab");
    const column = (): FakeEl => s.menu.querySelectorAll(".trade-scroll").find((c) => c.dataset["side"] === "partner") as FakeEl;
    const tapPartner = (i: number, at: number): string => {
      const row = column().querySelectorAll("tbody tr")[i] as FakeEl;
      const id = (row.getAttribute("id") ?? "").replace("tr-partner-", "");
      row.fire("click", { clientX: 50, clientY: row.getBoundingClientRect().top + 10, timeStamp: at });
      s.a.pump();
      return id;
    };
    const old = tapPartner(2, 1000);
    s.a.key("p");
    s.a.key("ArrowDown");
    s.a.key("Enter");
    expect(s.a.top().id).toBe("trade");
    expect(s.front().offer.get).toEqual([]);
    expect(s.front().hold).toBeUndefined();
    const now = tapPartner(2, 1200);
    expect(now).not.toBe(old);
    expect(s.front().offer.get).toEqual([now]);
  });

  it("after a scroll by hand, a tap at the same point within half a second takes the player under it", () => {
    const s = live(phone);
    const first = s.idOf(2);
    const y = s.topOf(2) + 10;
    s.tapAt(y, 1000);
    s.menu.scrollTop += 3 * ROW;
    const under = s.idOf(5);
    s.tapAt(y, 1300);
    expect(both(s)).toEqual([first, under]);
  });

  it("leaving and reopening: an empty offer, the page at the top, no row held", () => {
    const s = live(phone);
    s.tapAt(s.topOf(5) + 10, 1000);
    s.menu.scrollTop = 500;
    s.a.key("Escape");
    expect(s.a.top().id).toBe("hub");
    s.a.key("5");
    s.a.key("Enter");
    expect(s.a.top().id).toBe("trade");
    expect(both(s)).toEqual([]);
    expect(s.front().hold).toBeUndefined();
    expect(s.menu.scrollTop).toBe(0);
  });
});

describe("F10 on a desktop window: a roster list that scrolls itself holds the picked row, in the list first", () => {
  const list = (s: ReturnType<typeof live>): FakeEl => s.menu.querySelectorAll(".trade-scroll")[0] as FakeEl;
  /** The row's top inside its list, under the list's own scroll. */
  const inList = (s: ReturnType<typeof live>, i: number): number => (s.rows()[i] as FakeEl & { offsetTop: number }).offsetTop - list(s).scrollTop;

  it("a row low in the list: the list takes up the offer's growth and the page does not move", () => {
    const s = live(false, true);
    const id = s.idOf(7);
    const was = s.topOf(7);
    s.tapAt(was + 10, 1000);
    expect(s.front().preview).toBeTruthy();
    expect(both(s)).toEqual([id]);
    expect(s.topOf(7)).toBe(was);
    expect(s.menu.scrollTop).toBe(0);
    expect(list(s).scrollTop).toBe(120);
  });

  it("a row near the list's top: the list stops with it clear of the table head and the page takes the rest", () => {
    const s = live(false, true);
    // By hand, three rows down the list: row 4 is one row under the head.
    list(s).scrollTop = 3 * ROW;
    const was = s.topOf(4);
    s.tapAt(was + 10, 1000);
    expect(s.front().preview).toBeTruthy();
    expect(s.topOf(4)).toBe(was);
    expect(inList(s, 4)).toBe(TH);
    expect(s.menu.scrollTop).toBe(120 - ROW);
  });
});

describe("F10 on a phone: after Propose's answer, the later replies leave the page on it", () => {
  it("an accepted trade: the page goes to the answer and stays there through the new rosters, the save and the summaries", () => {
    const s = live(true);
    const offer = acceptable(s.a);
    s.a.key("p");
    const at = s.a.hh.call<{ teamId: string }[]>("partnerOrder").findIndex((x) => x.teamId === offer.partner);
    s.a.key("Home");
    for (let k = 0; k < at; k++) s.a.key("ArrowDown");
    s.a.key("Enter");
    /** Tap a player's row, turning units until it is on show. */
    const tapPlayer = (side: "user" | "partner", id: string, time: number): void => {
      const find = (): FakeEl | undefined => s.menu.querySelectorAll(".trade-table tr").find((r) => r.getAttribute("id") === `tr-${side}-${id}`);
      for (let n = 0; n < 3 && find() === undefined; n++) s.a.key("u");
      const row = find() as FakeEl;
      row.fire("click", { clientX: 50, clientY: row.getBoundingClientRect().top + 10, timeStamp: time });
      s.a.pump();
    };
    tapPlayer("user", offer.give[0] as string, 1000);
    s.a.key("Tab");
    // By hand, far down the page: the row he then picks is held well away from where the answer sits.
    s.menu.scrollTop = 600;
    tapPlayer("partner", offer.get[0] as string, 3000);
    expect(s.front().offer).toMatchObject(offer);
    expect(s.front().hold).toBeDefined();
    const before = s.a.reqs("teamSummary").length;
    s.a.key(" ");
    expect(s.a.frameText()).toMatch(/accept\./);
    expect(s.a.reqs("teamSummary").length).toBe(before + 2);
    expect(s.menu.scrollTop).toBe(ANSWER - 16);
    expect(s.front().hold).toBeUndefined();
  });
});

/** A one-for-one offer the model accepts, found on a second session holding the same save. */
function acceptable(a: ReturnType<typeof seasonApp>): TradeOffer {
  let got: FranchiseReply | undefined;
  const fs = new FranchiseSession(prepared, (m) => {
    if ("res" in m) got = (m as unknown as { res: FranchiseReply }).res;
  });
  const ask = <K extends FranchiseReply["op"]>(req: FranchiseRequest, op: K): Extract<FranchiseReply, { op: K }> => {
    fs.handle(structuredClone(req), 1);
    expect(got?.op).toBe(op);
    return got as Extract<FranchiseReply, { op: K }>;
  };
  const user = (a.fr()["stored"] as { team: { id: string } }).team.id;
  fs.handle({ op: "load", save: structuredClone(a.fr().record.save) }, 1);
  const mine = ask({ op: "teamSummary", teamId: user }, "teamSummary").summary;
  for (const t of ask({ op: "leagueSummaries" }, "leagueSummaries").summaries) {
    if (t.teamId === user) continue;
    for (const [pos, ps] of Object.entries(mine.positions)) {
      const theirs = t.positions[pos as keyof typeof t.positions].players;
      for (const [g, w] of [
        [ps.players[0], theirs.at(-1)],
        [ps.players.at(-1), theirs[0]],
      ]) {
        if (g === undefined || w === undefined) continue;
        const offer = { partner: t.teamId, give: [g.id], get: [w.id] };
        if (ask({ op: "evaluateTrade", offer }, "trade").preview.answer.code === "accepted") return offer;
      }
    }
  }
  throw new Error("no offer the model accepts");
}
