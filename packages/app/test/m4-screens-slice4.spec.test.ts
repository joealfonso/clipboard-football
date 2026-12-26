// Spec checks for M4 franchise screens, slice 4 (docs/specs/m4-franchise-screens.md revision 2: F10
// Trade, F7's Trades row and its table of closed reasons, settled O10, N1, FR13, FR18, FR20, FR21),
// beside trade-screen.test.ts, whose helpers this file copies. Gaps filled: the closed reasons as the
// worker really reports them through a season, O10, the cap read from LeagueFacts, the meter's text
// and aria without the margin, createsNeed's answer, a trade that survives a reload, determinism,
// one gold mark and the pointer alone.
import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, TradeAnswer, TradeOffer } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, LeagueFacts, SeasonView, ToWorker } from "../src/engine/protocol";
import { positionName } from "../src/ui/draftRoom";
import * as S from "../src/ui/screens";
import { readLog } from "../src/ui/storage";
import * as T from "../src/ui/trade";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FakeEl, MOTION, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const AFTER = data.tradeAi.tradeDeadline.afterWeek;

installFakeDom();
// FR18's log lives in localStorage: an in-memory one for these tests.
const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

/** A worker session answered in Node. */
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

function reply<O extends FranchiseReply["op"]>(r: FranchiseReply, op: O): Extract<FranchiseReply, { op: O }> {
  if (r.op !== op) throw new Error(`expected ${op}, got ${JSON.stringify(r).slice(0, 300)}`);
  return r as Extract<FranchiseReply, { op: O }>;
}

/** Offers between the user and one partner the trade model answers with `code`: one player each way, first found. */
function findOffer(ask: (r: FranchiseRequest) => FranchiseReply, user: string, code: TradeAnswer["code"], partner?: string): TradeOffer | null {
  const mine = reply(ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
  for (const t of reply(ask({ op: "leagueSummaries" }), "leagueSummaries").summaries) {
    if (t.teamId === user || (partner !== undefined && t.teamId !== partner)) continue;
    for (const [pos, ps] of Object.entries(mine.positions)) {
      const theirs = t.positions[pos as keyof typeof t.positions].players;
      for (const [g, w] of [
        [ps.players[0], theirs[theirs.length - 1]],
        [ps.players[ps.players.length - 1], theirs[0]],
      ] as const) {
        if (g === undefined || w === undefined) continue;
        const o = { partner: t.teamId, give: [g.id], get: [w.id] };
        if (reply(ask({ op: "evaluateTrade", offer: o }), "trade").preview.answer.code === code) return o;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- the App, from the hub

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
    pressed: null,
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
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  /** A pointer click on the frame's button for `k` (the pointer path picks its data-key). */
  const click = (k: string): void => {
    const b = frame().querySelectorAll("button").find((x) => x.getAttribute("data-key") === k && !x.classes.includes("off"));
    if (b === undefined) throw new Error(`no button ${k} on ${top().id}`);
    hh.call("pick", k);
    pump();
  };
  return { hh, app: hh.app, pump, key, top, fr, reqs, model, frameText, sent, fs, frame, click };
}

/** From the main menu: a new franchise for seed 2026, auto-drafted, then the hub. */
function toHub(a: ReturnType<typeof seasonApp>): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; team: unknown; slot: number | "random" };
  f.seed = 2026;
  f.team = null; // F3 opened on a random seed and keeps its team by name: take this league's first, the same every run.
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top().id).toBe("draftRecap");
  a.key("1");
  expect(a.top().id).toBe("hub");
}

interface Front {
  offer: T.OfferDraft;
  side: T.TradeSide;
  unit: Record<T.TradeSide, number>;
  sel: Record<T.TradeSide, number>;
  answer: unknown;
  preview: unknown;
}

/** Moves the focused side's highlight onto a player, through the unit key and the arrows. */
function highlight(a: ReturnType<typeof seasonApp>, t: Front, side: T.TradeSide, playerId: string): void {
  if (t.side !== side) a.key("ArrowRight");
  expect(t.side).toBe(side);
  for (let u = 0; u < 3; u++) {
    const lines = a.hh.call<T.TradeLine[]>("tradeSideLines", t, side);
    const i = lines.findIndex((l) => l.p.id === playerId);
    if (i >= 0) {
      a.key("Home");
      for (let k = 0; k < i; k++) a.key("ArrowDown");
      expect(t.sel[side]).toBe(i);
      return;
    }
    a.key("u");
  }
  throw new Error(`no line for ${playerId}`);
}

/** Builds `offer` on screen: the partner from the list, each player by Enter on his line. */
function build(a: ReturnType<typeof seasonApp>, offer: TradeOffer): Front {
  if (a.top().id !== "tradePartner") a.key("p");
  expect(a.top().id).toBe("tradePartner");
  const order = a.hh.call<{ teamId: string }[]>("partnerOrder");
  const i = order.findIndex((x) => x.teamId === offer.partner);
  a.key("Home");
  for (let k = 0; k < i; k++) a.key("ArrowDown");
  a.key("Enter");
  expect(a.top().id).toBe("trade");
  const t = a.top()["t"] as Front;
  expect(t.offer.partner).toBe(offer.partner);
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

type A = ReturnType<typeof seasonApp>;

/** Gold marks on screen: menu rows' highlight and selected table lines, outside inert subtrees. */
function goldMarks(root: FakeEl): FakeEl[] {
  const out: FakeEl[] = [];
  const walk = (e: FakeEl, inert: boolean): void => {
    const now = inert || e.attrs.has("inert") || e.inert;
    if (!now && ((e.tagName === "button" && e.classes.includes("row") && e.classes.includes("hl")) || (e.tagName === "tr" && e.classes.includes("sel")))) out.push(e);
    for (const c of e.elements) walk(c, now);
  };
  walk(root, false);
  return out;
}

/** An offer the model answers createsNeed: one of your best players for a partner's starter. */
function findNeed(ask: (r: FranchiseRequest) => FranchiseReply, user: string): TradeOffer | null {
  const mine = reply(ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
  const best = Object.values(mine.positions).flatMap((p) => p.players).sort((x, y) => y.overall - x.overall).slice(0, 12);
  for (const t of reply(ask({ op: "leagueSummaries" }), "leagueSummaries").summaries) {
    if (t.teamId === user) continue;
    for (const ps of Object.values(t.positions)) {
      const w = ps.players[0];
      if (w === undefined) continue;
      for (const g of best) {
        const o = { partner: t.teamId, give: [g.id], get: [w.id] };
        if (reply(ask({ op: "evaluateTrade", offer: o }), "trade").preview.answer.code === "createsNeed") return o;
      }
    }
  }
  return null;
}

const userOf = (a: A): string => (a.fr()["stored"] as { team: { id: string } }).team.id;
const tradesRow = (a: A): S.ScreenRow | undefined => a.model().rows.find((r) => r.label === "Trades");
const closedLog = (): number => readLog()?.trades?.filter((e) => e.event === "closed").length ?? 0;

/** A bare worker on the app's stored save, to find offers the model answers a given way. */
function askerOn(a: A): (r: FranchiseRequest) => FranchiseReply {
  const w = session();
  w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
  return w.ask;
}

describe("F7/FR21: the Trades row through a real season, as the worker reports the window", () => {
  it("open with afterWeek's note; a partly played week; after the deadline; the playoffs; the season complete; each press while closed logged", () => {
    store.clear();
    const a = seasonApp();
    toHub(a);
    expect(tradesRow(a)).toMatchObject({ key: "5", on: true, note: `Open until after week ${AFTER}` });
    // A partly played week: the user's game final, the rest not (C2).
    const mine = (a.fr()["season"] as { view: SeasonView }).view.userGame?.gameId as string;
    a.fs.handle({ op: "simGame", gameId: mine });
    a.hh.call("refreshSeason");
    a.pump();
    expect(tradesRow(a)).toMatchObject({ on: false, reason: "finish this week's games first" });
    let n = closedLog();
    a.key("5");
    expect(a.top().id).toBe("hub");
    expect(closedLog()).toBe(n + 1);
    const seen = new Set<string>();
    for (let k = 0; k < 40 && a.top().id === "hub"; k++) {
      const v = (a.fr()["season"] as { view: SeasonView }).view;
      const row = tradesRow(a);
      if (v.phase === "regularSeason" && v.openWeek !== null && v.openWeek > AFTER + 1 && !seen.has("deadline")) {
        seen.add("deadline");
        expect(row).toMatchObject({ on: false, reason: `trading closed after week ${AFTER}` });
        n = closedLog();
        a.key("5");
        expect(a.hh.app["status"]).toBe(`Trades: trading closed after week ${AFTER}.`);
        expect(closedLog()).toBe(n + 1);
      }
      if (k > 0 && v.phase === "regularSeason" && v.openWeek !== null && v.openWeek <= AFTER) expect(row, `week ${v.openWeek}`).toMatchObject({ on: true, note: `Open until after week ${AFTER}` });
      if (v.phase === "playoffs" && !seen.has("playoffs")) {
        seen.add("playoffs");
        expect(row).toMatchObject({ on: false, reason: "closed for the playoffs" });
      }
      const sim = a.model().rows.find((r) => r.action === "hubSim");
      if (sim === undefined || !sim.on) break;
      a.key("2");
      a.key(" ");
    }
    expect(seen).toEqual(new Set(["deadline", "playoffs"]));
    if (a.top().id === "champion") a.key("1");
    expect(tradesRow(a)).toMatchObject({ on: false, reason: "the season is complete" });
  });
});

describe("F10 and the rules around it", () => {
  it("O10: another team's roster (League, Teams, Enter) offers no trade, and its keys start none", () => {
    const a = seasonApp();
    toHub(a);
    a.key("4");
    a.key("4");
    // Open a team that isn't yours.
    a.key("Enter");
    for (let k = 0; k < 3 && a.top()["teamId"] === userOf(a); k++) {
      a.key("Escape");
      a.key("ArrowDown");
      a.key("Enter");
    }
    expect(a.top().id).toBe("fRoster");
    expect(a.top()["teamId"]).not.toBe(userOf(a));
    for (const r of a.model().rows) expect(`${r.label} ${r.note ?? ""}`).not.toMatch(/trade/i);
    expect(a.frameText()).not.toMatch(/trade with/i);
    for (const k of ["t", "T", "5", "p"]) a.key(k);
    expect(["fRoster", "fCard"]).toContain(a.top().id);
    expect(a.reqs("evaluateTrade")).toHaveLength(0);
  });

  it("the per-side cap is LeagueFacts.maxPerSide: with 2 in the league's facts, a third player says 'At most 2 players a side.'", () => {
    const a = seasonApp();
    toHub(a);
    a.key("5");
    a.key("Enter");
    expect(a.top().id).toBe("trade");
    a.fr()["league"] = { ...(a.fr()["league"] as LeagueFacts), maxPerSide: 2 };
    const t = a.top()["t"] as Front;
    for (let k = 0; k < 3; k++) {
      if (k > 0) a.key("ArrowDown");
      a.key("Enter");
    }
    expect(t.offer.give).toHaveLength(2);
    expect(a.hh.app["status"]).toBe("At most 2 players a side.");
  });

  it("FR20: the meter's text and aria name each team's whole-roster change and nothing else: no sum, no margin, no answer before Propose", () => {
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const no = findOffer(ask, userOf(a), "valueTooLow") as TradeOffer;
    expect(no).not.toBeNull();
    a.key("5");
    build(a, no);
    const preview = reply(ask({ op: "evaluateTrade", offer: no }), "trade").preview;
    const nick = a.hh.call<string>("seasonNick", no.partner);
    const f = a.frame();
    const meter = f.querySelector(".trade-meter");
    // Revision 3, F10: 'The meter's accessible name reads "Change in roster value. You: minus 1.8.
    // Comets: they gain."' and the partner's side is "one word from the sign of values.partner.gap
    // rounded to one decimal: "They gain" above 0.0, "They lose" below, "No change" at 0.0. No number".
    const ug = Math.round((preview.values?.user.gap as number) * 10) / 10;
    const pg = Math.round((preview.values?.partner.gap as number) * 10) / 10;
    expect(ug, "this offer's own change is not 0.0").not.toBe(0);
    const word = pg > 0 ? "they gain" : pg < 0 ? "they lose" : "no change";
    expect(meter?.getAttribute("aria-label")).toBe(`Change in roster value. You: ${ug < 0 ? "minus" : "plus"} ${Math.abs(ug).toFixed(1)}. ${nick}: ${word}.`);
    const words = [f.textContent, ...f.all().flatMap((e) => [...e.attrs.values()])].join("\n");
    expect(words).not.toMatch(/margin|required|needs at least|in total|sum of|you get more/i);
    expect(words).not.toMatch(/say no|accept\.|Not enough for them/);
    const margin = (preview.answer as { margin?: number }).margin;
    expect(margin).toBeDefined();
    // FR20 (revision 3): the meter shows values.user.gap; the margin is never shown. Only the user's
    // figure is on screen now (FR27), so the margin's figure is absent unless it is that one.
    if (T.gapText(preview.values?.user.gap as number) !== T.gapText(margin as number)) expect(words).not.toContain(T.gapText(margin as number));
  });

  it("createsNeed: no answer before Propose; after it 'The <team> say no.' and 'It leaves them short at <position>.', and the offer stays", () => {
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const need = findNeed(ask, userOf(a));
    if (need === null) throw new Error("no createsNeed offer found on this save");
    a.key("5");
    const t = build(a, need);
    expect(a.frameText()).not.toMatch(/short at /);
    a.key(" ");
    const ans = reply(ask({ op: "evaluateTrade", offer: need }), "trade").preview.answer as Extract<TradeAnswer, { code: "createsNeed" }>;
    const nick = a.hh.call<string>("seasonNick", need.partner);
    const text = a.frameText();
    expect(text).toContain(`The ${nick} say no.`);
    expect(text).toContain(`It leaves them short at ${positionName(ans.position)}.`);
    expect(t.offer.give).toEqual(need.give);
    expect(t.offer.get).toEqual(need.get);
  });

  it("an accepted trade survives a reload: the stored rosters and the user's roster screen keep the new player", () => {
    const a = seasonApp();
    toHub(a);
    const user = userOf(a);
    const ask = askerOn(a);
    const yes = findOffer(ask, user, "accepted") as TradeOffer;
    expect(yes).not.toBeNull();
    a.key("5");
    build(a, yes);
    a.key(" ");
    a.key("Escape");
    const save = structuredClone(a.fr().record.save);
    const b = seasonApp();
    b.hh.call("storeFranchise", save);
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save }, "continue");
    b.pump();
    expect(b.top().id).toBe("hub");
    const stored = b.fr().record.save;
    expect(stored.rosters[user]).toContain(yes.get[0]);
    expect(stored.rosters[user]).not.toContain(yes.give[0]);
    expect(stored.rosters[yes.partner]).toContain(yes.give[0]);
    expect(stored.trades).toHaveLength(1);
    b.key("3");
    expect(b.top().id).toBe("fRoster");
    const ids = new Set<string>();
    for (let u = 0; u < 3; u++) {
      for (const l of b.hh.call<{ p: { id: string } }[]>("rosterLines", b.top())) ids.add(l.p.id);
      b.key("ArrowRight");
    }
    expect(ids.has(yes.get[0] as string)).toBe(true);
    expect(ids.has(yes.give[0] as string)).toBe(false);
  });

  it("determinism: the same offer on the same save gets the same answer and the same franchise afterwards", () => {
    const a = seasonApp();
    toHub(a);
    const save = structuredClone(a.fr().record.save);
    const ask = askerOn(a);
    for (const code of ["accepted", "valueTooLow"] as const) {
      const o = findOffer(ask, userOf(a), code) as TradeOffer;
      const run = (): { answer: unknown; save: unknown } => {
        const w = session();
        w.ask({ op: "load", save: structuredClone(save) });
        const ev = reply(w.ask({ op: "evaluateTrade", offer: o }), "trade").preview;
        const p = reply(w.ask({ op: "proposeTrade", offer: o }), "tradeProposed");
        expect(p.answer, code).toEqual(ev.answer);
        return { answer: p.answer, save: reply(w.ask({ op: "save" }), "saved").save };
      };
      const one = run();
      const two = run();
      expect(two.answer, code).toEqual(one.answer);
      expect({ ...(two.save as object), build: undefined }, code).toEqual({ ...(one.save as object), build: undefined });
    }
  });
});

describe("FR1, A1 and the pointer alone on F10", () => {
  it("one gold mark on the partner list and on the trade screen (either side focused)", () => {
    const a = seasonApp();
    toHub(a);
    expect(goldMarks(a.frame()), "hub").toHaveLength(1);
    a.key("5");
    expect(a.top().id).toBe("tradePartner");
    expect(goldMarks(a.frame()), "partner list").toHaveLength(1);
    a.key("Enter");
    expect(goldMarks(a.frame()), "trade, your side").toHaveLength(1);
    a.key("ArrowRight");
    expect(goldMarks(a.frame()), "trade, their side").toHaveLength(1);
    expect(a.model().rows.length).toBeLessThanOrEqual(7);
    expect(a.model().rows.filter((r) => r.action === "tradePropose")).toHaveLength(1);
  });

  it("the pointer alone: hub Trades, a partner by its line and the legend, a player each side by line and legend, Propose", () => {
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const no = findOffer(ask, userOf(a), "valueTooLow") as TradeOffer;
    const onKey = vi.fn();
    a.app["onKey"] = onKey;
    a.click("5");
    expect(a.top().id).toBe("tradePartner");
    const order = a.hh.call<{ teamId: string }[]>("partnerOrder");
    const line = (id: string): FakeEl | undefined => a.frame().querySelectorAll("tr").find((tr) => tr.getAttribute("id")?.endsWith(id) === true);
    const pl = line(no.partner) ?? a.frame().querySelectorAll(".draft-overlay tbody tr, tbody tr")[order.findIndex((x) => x.teamId === no.partner)];
    pl?.fire("click");
    a.pump();
    if (a.top().id === "tradePartner") a.click("Enter");
    expect(a.top().id).toBe("trade");
    const t = a.top()["t"] as Front;
    expect(t.offer.partner).toBe(no.partner);
    const pick = (side: T.TradeSide, id: string): void => {
      if (t.side !== side) a.click("Tab");
      expect(t.side).toBe(side);
      for (let u = 0; u < 3 && line(`${side}-${id}`) === undefined; u++) a.click("U");
      const tr = line(`${side}-${id}`);
      expect(tr, id).toBeDefined();
      tr?.fire("click");
      a.pump();
      if (!(side === "user" ? t.offer.give : t.offer.get).includes(id)) a.click("Enter");
      expect(side === "user" ? t.offer.give : t.offer.get).toContain(id);
    };
    pick("user", no.give[0] as string);
    pick("partner", no.get[0] as string);
    a.click("Space");
    expect(a.reqs("proposeTrade")).toHaveLength(1);
    expect(a.frameText()).toMatch(/say no\./);
    expect(onKey).not.toHaveBeenCalled();
  });
});

describe("FR20: the meter's two numbers are each team's own whole-roster change", () => {
  it("the user's and the partner's gaps come from their own sides and need not mirror (an offer where they differ exists)", () => {
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const user = userOf(a);
    const mine = reply(ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
    const ours = Object.values(mine.positions).flatMap((p) => p.players);
    let found: { offer: TradeOffer; user: number; partner: number } | null = null;
    let tried = 0;
    // Uneven offers in role: a starter for a bench player, two for two across positions.
    for (const t of reply(ask({ op: "leagueSummaries" }), "leagueSummaries").summaries.slice(0, 8)) {
      if (t.teamId === user || found !== null) continue;
      const theirs = Object.values(t.positions).flatMap((p) => p.players);
      for (let i = 0; i < 6 && found === null; i++) {
        const give = [ours[i * 7 % ours.length], ours[(i * 11 + 3) % ours.length]].map((p) => p?.id as string);
        const get = [theirs[(i * 5 + 1) % theirs.length], theirs[(i * 13 + 2) % theirs.length]].map((p) => p?.id as string);
        for (const offer of [{ partner: t.teamId, give: give.slice(0, 1), get: get.slice(0, 1) }, { partner: t.teamId, give, get }]) {
          const v = reply(ask({ op: "evaluateTrade", offer }), "trade").preview.values;
          if (v === null) continue;
          tried++;
          if (Math.abs(v.user.gap + v.partner.gap) > 0.05) found = { offer, user: v.user.gap, partner: v.partner.gap };
        }
      }
    }
    expect(found, `every one of ${tried} offers tried had mirror gaps`).not.toBeNull();
    // The screen prints exactly those two numbers, each from its side (trade.ts meterValues).
    const preview = reply(ask({ op: "evaluateTrade", offer: (found as { offer: TradeOffer }).offer }), "trade").preview;
    expect(T.meterValues(preview)).toEqual({ user: found?.user, partner: found?.partner });
    expect(T.gapText(found?.user as number)).not.toBe(T.gapText(-(found?.partner as number)));
  });
});

// ---------------------------------------------------------------- re-check after 892d2f9 and 67d1339

const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("re-check: the Propose lock, off legend keys, the meter's designed scale, FR18's draft log", () => {
  it("while the answer is out, every trade key and a roster click change nothing and send nothing; the answer then lands", () => {
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const no = findOffer(ask, userOf(a), "valueTooLow") as TradeOffer;
    a.key("5");
    const t = build(a, no);
    const ev = (k: string): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    a.hh.call("onKey", ev(" "));
    expect(a.reqs("proposeTrade")).toHaveLength(1);
    const evals = a.reqs("evaluateTrade").length;
    const snapshot = JSON.stringify({ offer: t.offer, side: t.side, unit: t.unit, sel: t.sel });
    for (const k of ["Enter", "Tab", "ArrowRight", "ArrowDown", "u", "U", "p", "P", " ", "Escape"]) a.hh.call("onKey", ev(k));
    // A roster line clicked.
    a.hh.call<FakeEl>("menuFrame").querySelectorAll(".trade-table tbody tr")[2]?.fire("click");
    expect(a.top().id).toBe("trade");
    expect(JSON.stringify({ offer: t.offer, side: t.side, unit: t.unit, sel: t.sel })).toBe(snapshot);
    expect(a.reqs("proposeTrade")).toHaveLength(1);
    expect(a.reqs("evaluateTrade")).toHaveLength(evals);
    expect(a.hh.app["status"]).toBe("Waiting for the answer...");
    a.pump();
    expect(a.frameText()).toMatch(/say no\./);
  });

  it("DESIGN.md Rows, Off: an off legend key (Propose on an empty offer) has no outline at rest; dashed only with keyboard focus", () => {
    const a = seasonApp();
    toHub(a);
    a.key("5");
    a.key("Enter");
    const prop = a.hh.call<FakeEl>("menuFrame").querySelectorAll(".legend-key").find((b) => b.getAttribute("data-key") === "Space");
    expect(prop?.classes).toContain("off");
    const blocks = [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sels: (m[1] as string).split(",").map((x) => x.trim()), body: m[2] as string }));
    const atRest = blocks.filter((b) => b.sels.some((x) => /\.legend-key\.off\b/.test(x) && !/:focus|:hover/.test(x)));
    expect(atRest.length).toBeGreaterThan(0);
    for (const b of atRest) expect(b.body, b.sels.join(", ")).not.toMatch(/(outline|border)[^:;]*:\s*[^;]*dashed/);
    const focused = blocks.filter((b) => b.sels.some((x) => /\.legend-key\.off:focus-visible/.test(x)));
    expect(focused.some((b) => /outline:\s*1px dashed/.test(b.body))).toBe(true);
  });

  it("the meter's one bar, yours, fills |gap| / trade.meterMax from motion.json: a different value in the data changes the fill", () => {
    // Revision 3, F10: "Your side: values.user.gap ... with one bar growing from the center toward your
    // end on color.track, filled chalkSoft, scaled by trade.meterMax"; "Their side: ... No number and no
    // bar." (FR27: "draws no bar").
    expect(typeof (MOTION as unknown as { trade: { meterMax: number } }).trade.meterMax).toBe("number");
    const a = seasonApp();
    toHub(a);
    const ask = askerOn(a);
    const no = findOffer(ask, userOf(a), "valueTooLow") as TradeOffer;
    a.key("5");
    build(a, no);
    const v = reply(ask({ op: "evaluateTrade", offer: no }), "trade").preview.values;
    const fills = (max: number): string[] => {
      a.app["motion"] = { ...MOTION, trade: { ...(MOTION as unknown as { trade: object }).trade, meterMax: max } };
      return a.hh.call<FakeEl>("menuFrame").querySelectorAll(".meter-fill").map((e) => e.style["width"] ?? "");
    };
    expect(Math.abs(v?.user.gap ?? 0), "this offer moves the user's value").toBeGreaterThanOrEqual(0.05);
    const big = Math.max(Math.abs(v?.user.gap ?? 0), Math.abs(v?.partner.gap ?? 0)) * 4;
    const wide = fills(big);
    const narrow = fills(big * 2);
    expect(wide).toEqual([`${Math.round((Math.abs(v?.user.gap ?? 0) / big) * 100)}%`]);
    expect(narrow).not.toEqual(wide);
    // Past the scale the bar fills its half and no more.
    expect(fills(0.001)).toEqual(["100%"]);
  });

  it("FR18's draft log: a guarded extra pick is marked, a tab clicked counts as a tab change, and a resumed draft keeps its one entry", () => {
    store.clear();
    const a = seasonApp();
    (a.fr() as Record<string, unknown>)["record"] = null;
    a.key("3");
    const f = a.top()["f"] as { seed: number; team: unknown; slot: number | "random" };
    f.seed = 2026;
    f.team = null; // F3 opened on a random seed and keeps its team by name: take this league's first, the same every run.
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
    a.pump();
    f.slot = 1;
    a.key("4");
    expect(a.top().id).toBe("draft");
    // A tab by click (the pointer), then a hand pick.
    a.hh.call<FakeEl>("menuFrame").querySelectorAll(".tabs .tab")[3]?.fire("click");
    a.pump();
    a.key("Enter");
    // Kickers to their target by hand, then one more through the guard. K is second from the end of the tabs.
    const room = (a.app as unknown as { fr: { room: { tab: number; view: { user: { positions: { K: { target: number; count: number } } } } } } }).fr.room;
    for (let k = 0; k < 14 && room.tab !== 11; k++) a.key("ArrowRight");
    expect(room.tab).toBe(11);
    for (let k = 0; k < 10 && room.view.user.positions.K.count < room.view.user.positions.K.target; k++) a.key("Enter");
    expect(room.view.user.positions.K.count).toBe(room.view.user.positions.K.target);
    a.key("Enter");
    a.key("Enter");
    let d = readLog()?.drafts?.at(-1);
    expect(d?.picks[0]).toMatchObject({ by: "hand", tabChanges: 1 });
    expect(d?.picks.at(-1)).toMatchObject({ by: "hand", extra: true });
    expect(d?.picks.slice(0, -1).every((p) => p.extra !== true)).toBe(true);
    expect(d?.endedAt).toBeUndefined();
    const made = d?.picks.length ?? 0;
    // Save and exit, then a reload continues the same draft: the same log entry.
    a.key("Escape");
    a.key("5");
    const b = seasonApp();
    const save = structuredClone(a.fr().record.save);
    b.hh.call("storeFranchise", save);
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save }, "continue");
    b.pump();
    expect(b.top().id).toBe("draft");
    b.key("Enter");
    expect(readLog()?.drafts?.filter((x) => x.seed === 2026)).toHaveLength(1);
    d = readLog()?.drafts?.at(-1);
    expect(d?.picks).toHaveLength(made + 1);
  });
});
