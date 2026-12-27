// The trade screen, slice 4 (docs/specs/m4-franchise-screens.md F10 Trade and F7's Trades row): the
// pure words and offer rules in trade.ts, the screen models' caps, and the App driven from the hub
// through the partner list, an offer, a no and an accepted trade against a real FranchiseSession
// (the worker's side, in Node), with FR18's trade log.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, TeamSummary, TradeAnswer, TradeOffer } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, LeagueFacts, SeasonView, ToWorker } from "../src/engine/protocol";
import * as S from "../src/ui/screens";
import { readLog } from "../src/ui/storage";
import { parseMotion } from "../src/ui/templates";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as T from "../src/ui/trade";
import { declaredValue, el, htmlFor, lengthPx, textScale, type El } from "./css-cascade";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const facts: LeagueFacts = { rounds: data.roster.rosterSize, conferences: data.league.conferences, units: data.roster.units, maxPerSide: data.tradeAi.maxPerSide };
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

describe("trade.ts: the window's words, the offer and the answer sentences", () => {
  it("F7's table: one reason per tradeClosed code, the open note from afterWeek, the header line", () => {
    const closed = (reason: "draft" | "weekInProgress" | "deadlinePassed" | "postseason"): SeasonView["tradeClosed"] => ({ code: "windowClosed", reason, openWeek: null, afterWeek: AFTER });
    expect(T.tradeClosedReason(null, "regularSeason", AFTER)).toBeNull();
    expect(T.tradeClosedReason(closed("weekInProgress"), "regularSeason", AFTER)).toBe("finish this week's games first");
    expect(T.tradeClosedReason(closed("deadlinePassed"), "regularSeason", AFTER)).toBe(`trading closed after week ${AFTER}`);
    expect(T.tradeClosedReason(closed("postseason"), "playoffs", AFTER)).toBe("closed for the playoffs");
    expect(T.tradeClosedReason(closed("postseason"), "complete", AFTER)).toBe("the season is complete");
    expect(T.tradeClosedReason({ code: "gameInProgress", gameId: "g" }, "regularSeason", AFTER)).toBe("finish or quit your game first");
    expect(T.tradeOpenNote(9)).toBe("Open until after week 9");
    expect(T.tradeHeaderLine({ tradeClosed: null, phase: "regularSeason", afterWeek: 9 })).toBe("Trading closes after week 9");
    expect(T.tradeHeaderLine({ tradeClosed: closed("postseason"), phase: "playoffs", afterWeek: 9 })).toBe("Closed for the playoffs.");
  });

  it("the offer: Enter adds and removes, the per-side cap from LeagueFacts.maxPerSide, a new partner clears his side and says so", () => {
    let o = T.emptyOffer("T02");
    for (const id of ["a", "b", "c"]) o = T.toggleOffer(o, "user", id, 3).offer;
    expect(o.give).toEqual(["a", "b", "c"]);
    const over = T.toggleOffer(o, "user", "d", 3);
    expect(over.offer).toBe(o);
    expect(over.note).toBe("At most 3 players a side.");
    expect(T.toggleOffer(o, "user", "b", 3).offer.give).toEqual(["a", "c"]);
    o = T.toggleOffer(o, "partner", "x", 3).offer;
    const moved = T.changePartner(o, "T03", "Comets");
    expect(moved.offer).toEqual({ partner: "T03", give: ["a", "b", "c"], get: [] });
    expect(moved.note).toBe("Trading with the Comets now. Their side of the offer is cleared.");
    expect(T.changePartner(T.emptyOffer("T02"), "T03", "Comets").note).toBeNull();
  });

  it("signed one-decimal gaps; the meter's fill is decorative, on one designed scale; Propose's off sentences per code", () => {
    expect(T.gapText(3.44)).toBe("+3.4");
    expect(T.gapText(-1.75)).toBe("-1.8");
    expect(T.gapText(0.01)).toBe("0.0");
    // One designed scale (motion.json trade.meterMax): each gap on its own, a gap past it clamps.
    const two = T.meterFill({ user: -8.48, partner: 15.5 }, 20);
    expect(two.user).toBeCloseTo(0.424, 9);
    expect(two.partner).toBeCloseTo(0.775, 9);
    expect(T.meterFill({ user: 2, partner: -45 }, 20)).toEqual({ user: 0.1, partner: 1 });
    expect(T.meterFill({ user: 0, partner: 0 }, 20)).toEqual({ user: 0, partner: 0 });
    const nick = (id: string): string => (id === "T03" ? "Comets" : "Herons");
    const off = (a: TradeAnswer): string | null => T.answerOff(a, "T01", nick, 53);
    expect(off({ code: "badOffer", reason: "noPlayers", give: 1, get: 0, maxPerSide: 3 })).toBe("Add a player from each side.");
    expect(off({ code: "badOffer", reason: "unequalCounts", give: 2, get: 1, maxPerSide: 3 })).toBe("Rosters must stay at 53: trade the same number of players.");
    expect(off({ code: "badOffer", reason: "tooManyPlayers", give: 4, get: 4, maxPerSide: 3 })).toBe("At most 3 players a side.");
    expect(off({ code: "invalidRoster", teamId: "T03", position: "QB", count: 1, min: 2, max: 4 })).toBe("The Comets would have 1 quarterback. A roster carries 2 to 4.");
    expect(off({ code: "invalidRoster", teamId: "T01", position: "CB", count: 7, min: 4, max: 6 })).toBe("You would have 7 cornerbacks. A roster carries 4 to 6.");
    for (const code of ["accepted", "valueTooLow"] as const) expect(off({ code, valueBefore: 1, valueAfter: 2, gap: 1, margin: 0.5 })).toBeNull();
    expect(off({ code: "createsNeed", teamId: "T03", position: "CB", baseline: 80, startersBefore: 80, startersAfter: 70, shortfall: 10, maxDrop: 3 })).toBeNull();
    expect(T.appFault({ code: "badOffer", reason: "duplicatePlayer", give: 1, get: 1, maxPerSide: 3 })).toBe(true);
    expect(T.appFault({ code: "notYourPlayer", playerId: "p", teamId: "T03" })).toBe(true);
  });

  it("answers built only from the code and its numbers; the margin never appears", () => {
    const acc = T.answerLines({ code: "accepted", valueBefore: 10, valueAfter: 13.4, gap: 3.4, margin: 1.25 }, "Comets");
    // Revision 3: no partner number in the answer (FR27).
    expect(acc).toEqual({ result: "The Comets accept.", body: "Their roster value rises. The trade is made." });
    const no = T.answerLines({ code: "valueTooLow", valueBefore: 10, valueAfter: 10.8, gap: 0.8, margin: 1.25 }, "Comets");
    expect(no).toEqual({ result: "The Comets say no.", body: "It doesn't add enough value for them." });
    expect(JSON.stringify([acc, no])).not.toMatch(/1\.3|1\.25/);
    expect(T.answerLines({ code: "createsNeed", teamId: "T03", position: "CB", baseline: 80, startersBefore: 80, startersAfter: 70, shortfall: 10, maxDrop: 3 }, "Comets")?.body).toBe("It leaves them short at cornerback.");
    expect(T.answerLines({ code: "gameInProgress", gameId: "g" }, "Comets")).toBeNull();
  });

  it("after lines: only the positions the offer moves, count of target, short a starter, and the unit averages that move", () => {
    const w = session();
    const teams = reply(w.ask({ op: "teams", seed: 2026 }), "teams").teams;
    const user = (teams[5] as { id: string }).id;
    w.ask({ op: "create", seed: 2026, userTeam: user, draftSlot: 6, standouts: false, closeCalls: false });
    w.ask({ op: "setAutoDraft", on: true });
    w.ask({ op: "runDraft", through: "end" });
    const offer = findOffer(w.ask, user, "accepted") as TradeOffer;
    expect(offer).not.toBeNull();
    const preview = reply(w.ask({ op: "evaluateTrade", offer }), "trade").preview;
    const before: TeamSummary = reply(w.ask({ op: "teamSummary", teamId: user }), "teamSummary").summary;
    const after = preview.after?.user as TeamSummary;
    const players = T.playersById(before);
    const theirs = T.playersById(reply(w.ask({ op: "teamSummary", teamId: offer.partner }), "teamSummary").summary);
    const moved = T.offerPositions([...offer.give, ...offer.get], new Map([...players, ...theirs]), facts);
    const parts = T.afterParts(before, after, moved);
    for (const p of moved) {
      const a = after.positions[p];
      expect(parts).toContain(`${p} ${a.count}/${a.target}${a.count < a.min ? ", short a starter" : ""}`);
    }
    for (const u of T.TRADE_UNITS) {
      const moves = before.averages[u] !== after.averages[u];
      expect(parts.some((x) => x.startsWith(T.TRADE_UNIT_WORD[u])), u).toBe(moves);
    }
    const line = T.afterLine("you", parts);
    expect(line).toMatch(/^After the trade, you: [A-Z]+ \d+\/\d+/);
    expect(T.afterLine("you", [])).toBeNull();
  });
});

describe("motion.json version 9: the trade meter's scale", () => {
  it("trade.meterMax is 20, required, and refused missing, not a number, 0 or less", () => {
    const raw = JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/ui/motion.json"), "utf8")) as Record<string, unknown>;
    expect(raw["version"]).toBe(9);
    expect(parseMotion(raw).trade.meterMax).toBe(20);
    const without = { ...raw };
    delete without["trade"];
    expect(() => parseMotion(without)).toThrow(/trade\.meterMax/);
    for (const bad of [{ meterMax: "20" }, { meterMax: 0 }, { meterMax: -5 }]) expect(() => parseMotion({ ...raw, trade: bad })).toThrow(/trade\.meterMax/);
  });
});

describe("screen models: the hub's Trades row and F10 under the caps", () => {
  it("every state: at most 7 rows with unique keys, at most 5 decisions; F10 has six choices and one decision, Propose", () => {
    const hubs = (["loading", "game", "bye", "ownFinal", "inProgress", "out", "firstRoundBye", "complete"] as const).flatMap((state) => [
      S.hubScreen({ state, playoffs: false, trades: { open: true, note: T.tradeOpenNote(AFTER) } }),
      S.hubScreen({ state, playoffs: true, trades: { open: false, reason: "closed for the playoffs" } }),
    ]);
    const trades = [null, "Add players from each roster.", "Finish this week's games first.", `Trading closed after week ${AFTER}.`, "Closed for the playoffs.", "The season is complete.", "Finish or quit your game first."].map((off) => S.tradeScreen({ partner: "Comets", unit: "Offense", proposeOff: off }));
    const models = [...hubs, ...trades, S.tradePartnerScreen({ empty: false }), S.tradePartnerScreen({ empty: true })];
    const saves = new Set(["hubPlay", "hubSim", "tradePropose"]);
    for (const m of models) {
      expect(m.rows.length, m.id).toBeLessThanOrEqual(7);
      expect(new Set(m.rows.map((r) => r.key)).size, m.id).toBe(m.rows.length);
      expect(m.rows.filter((r) => saves.has(r.action)).length, m.id).toBeLessThanOrEqual(5);
    }
    const t = S.tradeScreen({ partner: "Comets", unit: "Offense", proposeOff: null });
    expect(t.rows.map((r) => `${r.key} ${r.label}`)).toEqual(["P Partner", "Enter Add or remove", "Tab Other side", "U Unit", "Space Propose", "Esc Back"]);
    expect(t.rows.filter((r) => r.action === "tradePropose")).toHaveLength(1);
    const hub = S.hubScreen({ state: "game", playoffs: false, trades: { open: true, note: "Open until after week 9" } });
    expect(hub.rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Play this game", "2 Sim this week", "3 Roster", "4 League", "5 Trades", "Esc Franchise menu"]);
    expect(hub.rows[4]?.note).toBe("Open until after week 9");
    const shut = S.hubScreen({ state: "complete", playoffs: false, trades: { open: false, reason: "the season is complete" } });
    expect(shut.rows[4]).toMatchObject({ on: false, reason: "the season is complete" });
    expect(S.pickRow(S.tradeScreen({ partner: "Comets", unit: "Offense", proposeOff: "Finish this week's games first." }), "Space")).toEqual({ t: "reason", text: "Propose: finish this week's games first." });
  });
});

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

/** A trade screen's state with a one-for-one offer built (the window is what each case changes). */
function closedFront(): Front {
  return { offer: { partner: "T01", give: ["a"], get: ["b"] }, side: "user", unit: { user: 0, partner: 0 }, sel: { user: 0, partner: 0 }, scroll: { user: 0, partner: 0 }, user: null, partner: null, preview: undefined, previewId: 0, answer: null, waiting: false, afterNo: null } as unknown as Front;
}

describe("the App: the hub's Trades row, the partner list, an offer, a no and a yes", () => {
  let a: ReturnType<typeof seasonApp>;
  let user: string;
  let ask: (r: FranchiseRequest) => FranchiseReply;
  beforeAll(() => {
    store.clear();
    a = seasonApp();
    toHub(a);
    user = (a.fr()["stored"] as { team: { id: string } }).team.id;
    // A second session on the same save, to find offers the model answers each way.
    const w = session();
    w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
    ask = w.ask;
  });

  it("F7: Trades is row 5, open until after the deadline week; 5 opens the screen with the partner list first", () => {
    const rows = a.model().rows;
    expect(rows.map((r) => r.key)).toEqual(["1", "2", "3", "4", "5", "Esc"]);
    expect(rows[4]).toMatchObject({ label: "Trades", on: true, note: `Open until after week ${AFTER}` });
    const before = a.reqs("teamSummary").length;
    a.key("5");
    expect(a.top().id).toBe("tradePartner");
    expect((a.hh.app["stack"] as Top[]).at(-2)?.id).toBe("trade");
    expect(a.reqs("teamSummary").length).toBe(before + 1);
    // No Needs column (C12), never the user's own team.
    const order = a.hh.call<{ teamId: string }[]>("partnerOrder");
    expect(order).toHaveLength(31);
    expect(order.some((x) => x.teamId === user)).toBe(false);
    expect(a.frameText()).not.toMatch(/Needs/);
    // Esc with no partner chosen: back to the hub.
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    expect(readLog()?.trades?.filter((e) => e.event === "open")).toHaveLength(1);
  });

  it("an empty offer: no meter, Propose off; one side: off with its sentence; at most maxPerSide a side", () => {
    a.key("5");
    const no = findOffer(ask, user, "valueTooLow") as TradeOffer;
    expect(no).not.toBeNull();
    a.key("Home");
    const order = a.hh.call<{ teamId: string }[]>("partnerOrder");
    for (let k = 0; k < order.findIndex((x) => x.teamId === no.partner); k++) a.key("ArrowDown");
    a.key("Enter");
    const t = a.top()["t"] as Front;
    expect(a.frameText()).toContain("Add players from each roster.");
    expect(a.frameText()).not.toContain("Change in roster value");
    const propose = (): S.ScreenRow => a.model().rows.find((r) => r.action === "tradePropose") as S.ScreenRow;
    expect(propose().on).toBe(false);
    const evals = a.reqs("evaluateTrade").length;
    a.key("Enter");
    expect(a.reqs("evaluateTrade").length).toBe(evals + 1);
    expect(propose()).toMatchObject({ on: false, reason: "add a player from each side" });
    // Fill the user's side to the cap: one more says so and changes nothing.
    for (let k = 1; k < facts.maxPerSide; k++) {
      a.key("ArrowDown");
      a.key("Enter");
    }
    expect(t.offer.give).toHaveLength(facts.maxPerSide);
    a.key("ArrowDown");
    a.key("Enter");
    expect(t.offer.give).toHaveLength(facts.maxPerSide);
    expect(a.hh.app["status"]).toBe(`At most ${facts.maxPerSide} players a side.`);
    // Empty it again.
    for (const id of [...t.offer.give]) {
      highlight(a, t, "user", id);
      a.key("Enter");
    }
    expect(T.offerEmpty(t.offer)).toBe(true);
  });

  it("a no: the meter shows your gap and their word before Propose, no answer until Propose; the offer stays; the next change is logged", () => {
    const no = findOffer(ask, user, "valueTooLow") as TradeOffer;
    const t = build(a, no);
    const preview = reply(ask({ op: "evaluateTrade", offer: no }), "trade").preview;
    const text = a.frameText();
    expect(text).toContain("Change in roster value");
    expect(text).toContain(T.gapText(preview.values?.user.gap as number));
    // Revision 3: the partner's side is a word (FR27).
    expect(text).toContain(T.partnerWord(preview.values?.partner.gap as number));
    expect(text).not.toMatch(/say no|accept\./);
    expect(text).toMatch(/After the trade, you: /);
    expect(text).toMatch(/After the trade, they: /);
    expect(a.model().rows.find((r) => r.action === "tradePropose")?.on).toBe(true);
    a.key(" ");
    expect(a.reqs("proposeTrade")).toHaveLength(1);
    expect(a.frameText()).toContain(T.answerLines(preview.answer, a.hh.call<string>("seasonNick", no.partner))?.result as string);
    expect(t.offer.give).toEqual(no.give);
    expect(t.offer.get).toEqual(no.get);
    expect(a.frameText()).not.toMatch(/After the trade, you: /);
    const offers = readLog()?.trades?.filter((e) => e.event === "offer") ?? [];
    expect(offers.at(-1)).toMatchObject({ answer: "valueTooLow", partner: no.partner, give: 1, get: 1, userGap: preview.values?.user.gap, partnerGap: preview.values?.partner.gap, meterWord: T.partnerWord(preview.values?.partner.gap as number) });
    // Changing the offer: the answer goes, the change is FR18's next step after the no.
    highlight(a, t, "user", no.give[0] as string);
    a.key("Enter");
    expect(t.answer).toBeNull();
    expect(readLog()?.trades?.filter((e) => e.event === "afterNo").at(-1)).toMatchObject({ answer: "valueTooLow", next: "changed" });
    highlight(a, t, "partner", no.get[0] as string);
    a.key("Enter");
    expect(T.offerEmpty(t.offer)).toBe(true);
  });

  it("a yes: Propose, both rosters asked again, the offer empties, the save is written with the trade", () => {
    const yes = findOffer(ask, user, "accepted") as TradeOffer;
    expect(yes).not.toBeNull();
    const t = build(a, yes);
    const saves = a.reqs("save").length;
    const sums = a.reqs("teamSummary").length;
    a.key(" ");
    expect(a.frameText()).toMatch(/accept\./);
    expect(a.frameText()).toContain("Their roster value ");
    expect(a.reqs("save").length).toBe(saves + 1);
    expect(a.reqs("teamSummary").length).toBe(sums + 2);
    expect(T.offerEmpty(t.offer)).toBe(true);
    expect(t.side).toBe("user");
    const saved = a.fr().record.save;
    expect(saved.trades).toHaveLength(1);
    expect(saved.rosters[user]).toContain(yes.get[0]);
    expect(saved.rosters[yes.partner]).toContain(yes.give[0]);
    // The rosters on screen are the new ones.
    const mine = a.hh.call<T.TradeLine[]>("tradeSideLines", t, "user");
    expect(T.playersById((t as unknown as { user: TeamSummary }).user).has(yes.get[0] as string)).toBe(true);
    expect(mine.every((l) => !l.inOffer)).toBe(true);
    a.key("Escape");
    expect(a.top().id).toBe("hub");
  });

  it("trading closed, each reason: the hub's row off with F7's sentence, Propose off with it, and every press logged", () => {
    const s = a.fr()["season"] as { view: SeasonView };
    const open = s.view;
    const cases: [SeasonView["tradeClosed"], SeasonView["phase"], string][] = [
      [{ code: "windowClosed", reason: "weekInProgress", openWeek: 1, afterWeek: AFTER }, "regularSeason", "finish this week's games first"],
      [{ code: "windowClosed", reason: "deadlinePassed", openWeek: AFTER + 1, afterWeek: AFTER }, "regularSeason", `trading closed after week ${AFTER}`],
      [{ code: "windowClosed", reason: "postseason", openWeek: null, afterWeek: AFTER }, "playoffs", "closed for the playoffs"],
      [{ code: "windowClosed", reason: "postseason", openWeek: null, afterWeek: AFTER }, "complete", "the season is complete"],
      [{ code: "gameInProgress", gameId: "g" }, "regularSeason", "finish or quit your game first"],
    ];
    for (const [closed, phase, words] of cases) {
      s.view = { ...open, tradeClosed: closed, phase };
      const row = a.hh.call<S.ScreenModel>("hubModel").rows.find((r) => r.action === "hubTrades");
      expect(row, words).toMatchObject({ on: false, reason: words });
      const before = readLog()?.trades?.filter((e) => e.event === "closed").length ?? 0;
      a.hh.call("pick", "5");
      expect(a.hh.app["status"]).toBe(`Trades: ${words}.`);
      expect(readLog()?.trades?.filter((e) => e.event === "closed").length).toBe(before + 1);
      // The trade screen, were it open: Propose off with the same sentence, and the press logged.
      const t = closedFront();
      const m = a.hh.call<S.ScreenModel>("tradeModel", t);
      expect(m.rows.find((r) => r.action === "tradePropose")).toMatchObject({ on: false, reason: words });
    }
    s.view = { ...open, tradeClosed: { code: "windowClosed", reason: "weekInProgress", openWeek: 1, afterWeek: AFTER } };
    (a.hh.app["stack"] as Top[]).push({ id: "trade", t: closedFront() });
    const before = readLog()?.trades?.filter((e) => e.event === "closed" && e.reason?.startsWith("Propose")).length ?? 0;
    const proposes = a.reqs("proposeTrade").length;
    a.key(" ");
    expect(a.reqs("proposeTrade").length).toBe(proposes);
    expect(readLog()?.trades?.filter((e) => e.event === "closed" && e.reason?.startsWith("Propose")).length).toBe(before + 1);
    (a.hh.app["stack"] as Top[]).pop();
    s.view = open;
  });
});

describe("the Propose lock and the answer always handled (review fix round)", () => {
  let a: ReturnType<typeof seasonApp>;
  let user: string;
  let ask: (r: FranchiseRequest) => FranchiseReply;
  beforeAll(() => {
    store.clear();
    a = seasonApp();
    toHub(a);
    user = (a.fr()["stored"] as { team: { id: string } }).team.id;
    const w = session();
    w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
    ask = w.ask;
    a.key("5");
  });
  /** Space without letting the worker answer: the proposeTrade request is queued, not handled. */
  const proposeHeld = (): void => {
    a.hh.call("onKey", { key: " ", repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  };

  it("A: Esc Back clicked (a legend key) while the answer is out does nothing but say so; the accepted trade is saved, rosters and summaries asked again", () => {
    const yes = findOffer(ask, user, "accepted") as TradeOffer;
    const t = build(a, yes);
    proposeHeld();
    expect((t as unknown as { waiting: boolean }).waiting).toBe(true);
    // A pointer press on a legend key goes through pick -> act.
    a.hh.call("pick", "Esc");
    expect(a.top().id).toBe("trade");
    expect(a.hh.app["status"]).toBe("Waiting for the answer...");
    a.hh.call("pick", "Enter");
    a.hh.call("pick", "U");
    expect(t.offer.give).toEqual(yes.give);
    const saves = a.reqs("save").length;
    const sums = a.reqs("teamSummary").length;
    const leagues = a.reqs("leagueSummaries").length;
    a.pump();
    expect(a.reqs("save").length).toBe(saves + 1);
    expect(a.reqs("teamSummary").slice(sums).map((r) => (r as { teamId: string }).teamId).sort()).toEqual([user, yes.partner].sort());
    expect(a.reqs("leagueSummaries").length).toBe(leagues + 1);
    expect(a.fr().record.save.trades.at(-1)?.partner).toBe(yes.partner);
    expect(readLog()?.trades?.filter((e) => e.event === "offer").at(-1)).toMatchObject({ partner: yes.partner, answer: "accepted" });
  });

  it("B: P clicked while the answer is out opens nothing; the answer logs and refreshes the partner it went to", () => {
    // Refresh the finder on the traded league.
    const w = session();
    w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
    ask = w.ask;
    const yes = findOffer(ask, user, "accepted") as TradeOffer;
    const t = build(a, yes);
    proposeHeld();
    a.hh.call("pick", "P");
    expect(a.top().id).toBe("trade");
    expect(a.hh.app["status"]).toBe("Waiting for the answer...");
    const sums = a.reqs("teamSummary").length;
    a.pump();
    expect(a.reqs("teamSummary").slice(sums).map((r) => (r as { teamId: string }).teamId)).toContain(yes.partner);
    expect(readLog()?.trades?.filter((e) => e.event === "offer").at(-1)).toMatchObject({ partner: yes.partner, answer: "accepted" });
    expect(T.offerEmpty(t.offer)).toBe(true);
  });

  it("the answer is handled even when the screen has closed: saved, both rosters and the summaries asked again", () => {
    const w = session();
    w.ask({ op: "load", save: structuredClone(a.fr().record.save) });
    const yes = findOffer(w.ask, user, "accepted") as TradeOffer;
    build(a, yes);
    proposeHeld();
    const trades = a.fr().record.save.trades.length;
    // The screen goes away by a path the lock doesn't cover (a sim error, say): the reply still lands.
    (a.hh.app["stack"] as Top[]).splice(-1, 1);
    expect(a.top().id).toBe("hub");
    const saves = a.reqs("save").length;
    const sums = a.reqs("teamSummary").length;
    a.pump();
    expect(a.reqs("save").length).toBe(saves + 1);
    expect(a.reqs("teamSummary").slice(sums).map((r) => (r as { teamId: string }).teamId).sort()).toEqual([user, yes.partner].sort());
    expect(a.fr().record.save.trades.length).toBe(trades + 1);
    expect(readLog()?.trades?.filter((e) => e.event === "offer").at(-1)).toMatchObject({ partner: yes.partner, answer: "accepted" });
  });
});

describe("FR18's draft log: picks by hand, by Auto-pick and auto-drafted, tab changes, the hand-off and the times", () => {
  it("one entry per draft in the play log", () => {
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
    // Pick 1 by hand after two tab changes, then Auto-pick at his next turn, then hand off.
    a.key("ArrowRight");
    a.key("ArrowRight");
    a.key("ArrowLeft");
    a.key("ArrowLeft");
    a.key("Enter");
    a.key("a");
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    const d = readLog()?.drafts?.at(-1);
    expect(d).toMatchObject({ seed: 2026, firstAutoPickRound: 2, handOffRounds: [3] });
    expect(d?.picks).toHaveLength(facts.rounds);
    expect(d?.picks[0]).toMatchObject({ round: 1, by: "hand", tabChanges: 4 });
    expect(d?.picks[1]).toMatchObject({ round: 2, by: "autoPick", tabChanges: 0 });
    expect(d?.picks.slice(2).every((p) => p.by === "autoDraft")).toBe(true);
    expect(typeof d?.startedAt).toBe("string");
    expect(typeof d?.endedAt).toBe("string");
  });
});

describe("revision 3: the partner's side of the meter is a word", () => {
  it("the word follows the one-decimal sign; the meter's text and aria carry your number and their word only", () => {
    expect(T.partnerWord(3.4)).toBe("They gain");
    expect(T.partnerWord(-0.06)).toBe("They lose");
    expect(T.partnerWord(0.04)).toBe("No change");
    expect(T.partnerWord(-0.04)).toBe("No change");
    expect(T.spokenGap(-1.75)).toBe("minus 1.8");
    expect(T.spokenGap(0.01)).toBe("zero");
  });
});

describe("F10: the selected line is revealed on a cursor key and the first reply after it, not on other replies", () => {
  it("Enter reveals now and again on its preview reply; a roster reply with no key pending leaves the page", () => {
    store.clear();
    const a = seasonApp();
    toHub(a);
    a.key("5");
    a.key("Enter");
    expect(a.top().id).toBe("trade");
    const app = a.app as unknown as { tradeRevealDue: boolean; tradeAwaitReply: boolean; revealPending: boolean; frSend: (r: FranchiseRequest, i: string) => void };
    const due: boolean[] = [];
    const real = (a.app as unknown as { revealTradeLine: () => void }).revealTradeLine;
    Object.assign(a.app, { render: () => { a.hh.call("revealHighlight"); due.push(app.tradeRevealDue); real.call(a.app); } });
    a.hh.call("revealHighlight");
    // A cursor key: Enter adds the highlighted player and asks for a preview.
    due.length = 0;
    a.key("Enter");
    expect(a.reqs("evaluateTrade").length).toBeGreaterThan(0);
    // The key's own render, then the preview reply's: both reveal.
    expect(due.slice(0, 2)).toEqual([true, true]);
    expect(app.tradeAwaitReply).toBe(false);
    // Down sends nothing: it reveals now but leaves nothing waiting, so a later answer to a clicked
    // Propose (no cursor key) doesn't pull the page back after a wheel scroll.
    a.key("ArrowRight");
    a.key("Enter");
    expect(app.tradeAwaitReply).toBe(false);
    due.length = 0;
    a.key("ArrowDown");
    expect(due).toEqual([true]);
    expect(app.tradeAwaitReply).toBe(false);
    due.length = 0;
    const proposals = a.reqs("proposeTrade").length;
    a.hh.call("pick", "Space");
    a.pump();
    expect(a.reqs("proposeTrade").length).toBe(proposals + 1);
    expect(due.length).toBeGreaterThan(0);
    expect(due.every((d) => !d)).toBe(true);
    // A plain data reply with no key pending: no reveal.
    due.length = 0;
    const me = (a.fr()["stored"] as { team: { id: string } }).team.id;
    app.frSend({ op: "teamSummary", teamId: me }, "tradeUserSummary");
    a.pump();
    expect(due.length).toBeGreaterThan(0);
    expect(due.every((d) => !d)).toBe(true);
  });
});

describe("F10 on a phone: the page is the only scroller, and a picked row stays put", () => {
  const PHONES = [
    { mode: "stacked" as const, env: { width: 390, height: 844 } },
    { mode: "stacked" as const, env: { width: 320, height: 568 } },
    { mode: "short" as const, env: { width: 844, height: 390 } },
  ];
  /** The roster's chain, html first: a phone's, or a desktop window's with no phone class. */
  const part = (html: El, ...rest: readonly (readonly [string, ...string[]])[]): El => {
    let at = el("div", ["menu-frame", "dashboard", "trade-frame", "one-roster"], el("div", ["main-menu"], el("body", [], html)));
    for (const [tag, ...classes] of rest) at = el(tag, classes, at);
    return at;
  };
  const SCROLL = [["section", "sheet", "trade-sheet"], ["div", "trade-side", "focused"], ["div", "trade-scroll"]] as const;

  it("the roster takes its table's height on a phone, and keeps its own scroll on desktop", () => {
    for (const { mode, env } of PHONES)
      for (const percent of [100, 125, 200]) {
        const box = part(htmlFor(mode, percent), ...SCROLL);
        // `flex: 1 1 0` in a sheet as tall as its content is 0 px: the bug.
        expect(declaredValue(box, "flex", env)).toBe("none");
        expect(declaredValue(box, "overflow", env)).toBe("visible");
        for (const form of [[], ["lines"]]) {
          const row = part(htmlFor(mode, percent), ...SCROLL, ["table", "trade-table", "dense", "roster", ...form], ["tbody"], ["tr"]);
          expect(lengthPx(row, form.length === 0 ? "height" : "min-height", env)).toBeGreaterThanOrEqual(44);
        }
      }
    const desk = part({ tag: "html", classes: [], parent: null, inline: textScale(100) }, ...SCROLL);
    expect(declaredValue(desk, "flex", { width: 1280, height: 720 })).toBe("1 1 0");
    expect(declaredValue(desk, "overflow-y", { width: 1280, height: 720 })).toBe("auto");
  });

  it("the meter's bar keeps clear of their word on a phone, which wraps with their name", () => {
    for (const { mode, env } of PHONES) {
      const row = part(htmlFor(mode, 100), ["div", "trade-meter"], ["div", "meter-row"]);
      expect(declaredValue(row, "flex-wrap", env)).toBe("wrap");
      expect(lengthPx(el("span", ["meter-bar", "user"], row), "margin-right", env)).toBeGreaterThanOrEqual(8);
    }
  });

  /** On F10 with a partner chosen by the keyboard. */
  function onTrade(): ReturnType<typeof seasonApp> {
    store.clear();
    const a = seasonApp();
    toHub(a);
    a.key("5");
    a.key("Enter");
    expect(a.top().id).toBe("trade");
    return a;
  }

  it("the help follows the roster on a phone and stays in the legend on desktop; Depth is the column that drops", () => {
    const a = onTrade();
    const where = (): string => {
      const frame = a.hh.call<FakeEl>("menuFrame");
      const help = frame.querySelector(".trade-help") as FakeEl;
      expect(frame.querySelector(".trade-table")?.dataset["drop"]).toBe("1");
      return help.parentElement === frame ? "page" : (help.parentElement as FakeEl).classes.join(" ");
    };
    expect(where()).toContain("key-legend");
    Object.assign(a.app, { phone: () => true });
    expect(where()).toBe("page");
    const kids = a.hh.call<FakeEl>("menuFrame").elements.map((e) => e.classes);
    const at = (c: string): number => kids.findIndex((k) => k.includes(c));
    expect(at("trade-help")).toBe(at("trade-sheet") + 1);
    expect(at("key-legend")).toBeGreaterThan(at("trade-help"));
  });

  const HEAD = 100;
  const ROW = 44;
  const LEGEND = 100;
  /** Renders for real into a menu 600 px tall whose offer grows by `grow` per player and again with the preview. */
  function live(grow: number) {
    const a = onTrade();
    const t = a.top()["t"] as Front & { hold?: unknown };
    const menu = (a.app as unknown as { root: { menu: FakeEl } }).root.menu;
    menu.clientHeight = 600;
    const lay = (): void => {
      const frame = menu.elements[0] as FakeEl;
      const n = t.offer.give.length + t.offer.get.length;
      const above = HEAD + n * grow + (t.preview == null ? 0 : grow);
      const place = (e: FakeEl, y: () => number, height: number): void =>
        void Object.assign(e, { offsetHeight: height, getBoundingClientRect: () => ({ left: 0, right: 0, width: 0, top: y(), bottom: y() + height, height }) });
      frame.querySelectorAll(".trade-scroll").forEach((s) =>
        s.querySelectorAll("tbody tr").forEach((r, i) => {
          place(r, () => above + i * ROW - menu.scrollTop, ROW);
          // The list has no scroll of its own.
          Object.assign(r, { offsetTop: i * ROW });
          s.clientHeight = 1e6;
        }),
      );
      const legend = frame.querySelector(".key-legend") as FakeEl;
      legend.style["position"] = "sticky";
      place(legend, () => 500, LEGEND);
    };
    const render = (): void => {
      a.hh.call("captureTradeScroll");
      menu.replaceChildren(a.hh.call<FakeEl>("menuFrame"));
      lay();
      a.hh.call("revealHighlight");
      a.hh.call("placeTradeScroll");
      a.hh.call("revealTradeLine");
    };
    Object.assign(a.app, { render });
    render();
    const row = (i: number): FakeEl => menu.querySelectorAll(".trade-scroll")[0]?.querySelectorAll("tbody tr")[i] as FakeEl;
    const topOf = (i: number): number => row(i).getBoundingClientRect().top;
    const click = (i: number, at = 0): void => row(i).fire("click", { clientX: 50, clientY: topOf(i) + 10, timeStamp: at });
    return { a, t, menu, row, topOf, click };
  }

  it("a pick holds its row through its own redraw and the preview's, and a later data reply's", () => {
    const s = live(60);
    const was = s.topOf(4);
    s.click(4);
    expect(s.t.offer.give).toHaveLength(1);
    expect(s.topOf(4)).toBe(was);
    s.a.pump();
    expect(s.t.preview).toBeTruthy();
    expect(s.topOf(4)).toBe(was);
    expect(s.menu.scrollTop).toBe(120);
  });

  it("never under the pinned legend: a row the legend half covered comes clear of it", () => {
    const s = live(60);
    // Row 9 runs from 496 to 540 and the legend starts at 500.
    s.click(9);
    s.a.pump();
    expect(s.topOf(9) + ROW).toBeLessThanOrEqual(500);
    expect(s.topOf(9) + ROW).toBeGreaterThan(498);
  });

  it("a scroll by the player ends the hold: the preview's reply leaves the page where he put it", () => {
    const s = live(60);
    s.click(4);
    s.menu.scrollTop = 900;
    s.a.pump();
    expect(s.t.preview).toBeTruthy();
    expect(s.menu.scrollTop).toBe(900);
    expect(s.t.hold).toBeUndefined();
  });

  it("a cursor key, the other side and the unit end the hold", () => {
    for (const k of ["ArrowDown", "Enter", "Tab", "u"]) {
      const s = live(60);
      s.click(4);
      s.a.pump();
      expect(s.t.hold).toBeDefined();
      (s.a.app as unknown as { onKey: (e: unknown) => void }).onKey({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      expect(s.t.hold, k).toBeUndefined();
    }
  });

  it("the second click of a double click lands on the same player even where his row could not be held", () => {
    const s = live(60);
    const id = s.row(2).getAttribute("id");
    const y = s.topOf(2) + 10;
    s.click(2, 1000);
    expect(s.t.offer.give).toHaveLength(1);
    // Another row is under the same point 200 ms later: he is the one taken out, and no one is added.
    s.row(3).fire("click", { clientX: 50, clientY: y, timeStamp: 1200 });
    expect(s.t.offer.give).toEqual([]);
    expect(s.row(2).getAttribute("id")).toBe(id);
    // A click later, or somewhere else, is its own pick.
    s.row(3).fire("click", { clientX: 50, clientY: y, timeStamp: 2000 });
    s.row(4).fire("click", { clientX: 50, clientY: y + 44, timeStamp: 2100 });
    expect(s.t.offer.give).toHaveLength(2);
  });

  /** A phone whose pinned bar is LEGEND tall, and 30 px taller with a status in it. */
  function phoneBar() {
    const s = live(60);
    Object.assign(s.a.app, { phone: () => true });
    const app = s.a.app as unknown as { renderStatus: (rebuilt?: boolean) => void; render: () => void; status: string };
    Reflect.deleteProperty(s.a.app, "renderStatus");
    const base = app.render;
    const bar = (): FakeEl => s.menu.querySelector(".key-legend") as FakeEl;
    const words = (): FakeEl => s.menu.querySelector(".status") as FakeEl;
    const barTop = (): number => 600 - LEGEND - (words().textContent === "" ? 0 : 30);
    const size = (): void => void Object.assign(bar(), { getBoundingClientRect: () => ({ left: 0, right: 0, width: 0, top: barTop(), bottom: 600, height: 600 - barTop() }) });
    const reveal = (s.a.app as unknown as { revealHighlight: () => void }).revealHighlight;
    // renderMenu's order: the status is written into the new frame before the rows are placed.
    Object.assign(s.a.app, {
      revealHighlight: () => {
        size();
        reveal.call(s.a.app);
        app.renderStatus(true);
      },
      render: base,
    });
    app.render();
    return { ...s, app, bar, words, barTop };
  }

  it("on a phone the status sits in the pinned bar over the keys, the one live region; a fourth tap says why", () => {
    const s = phoneBar();
    expect(s.words().parentElement).toBe(s.bar());
    expect(s.bar().elements[0]).toBe(s.words());
    expect(s.words().getAttribute("role")).toBe("status");
    expect(s.menu.all().filter((e) => e.getAttribute("role") === "status")).toHaveLength(1);
    for (const i of [1, 2, 3, 4]) {
      s.click(i, i * 1000);
      s.a.pump();
    }
    expect(s.t.offer.give).toHaveLength(3);
    expect(s.words().textContent).toBe("At most 3 players a side.");
    expect(s.topOf(4) + ROW).toBeLessThanOrEqual(s.barTop());
  });

  it("on a phone a status that lands with no redraw moves the picked row clear of the taller bar, and not a page he scrolled", () => {
    const s = phoneBar();
    s.click(7);
    s.a.pump();
    s.app.status = "";
    s.app.renderStatus();
    // The row just over the empty bar.
    s.menu.scrollTop += s.topOf(7) + ROW - s.barTop();
    expect(s.topOf(7) + ROW).toBe(s.barTop());
    s.app.status = "Waiting for the answer...";
    s.app.renderStatus();
    expect(s.barTop()).toBe(470);
    expect(s.topOf(7) + ROW).toBeLessThanOrEqual(470);
    s.app.status = "";
    s.app.renderStatus();
    s.menu.scrollTop = 0;
    s.app.status = "Waiting for the answer...";
    s.app.renderStatus();
    expect(s.menu.scrollTop).toBe(0);
  });

  it("on a phone a status with no redraw leaves the page alone when the picked row is out of sight above, by press or by the slow Working mark", () => {
    const s = phoneBar();
    s.click(4);
    s.a.pump();
    s.app.status = "";
    s.app.renderStatus();
    s.menu.scrollTop = 900;
    expect(s.topOf(4) + ROW).toBeLessThan(0);
    // An off Propose's reason.
    s.app.status = "Add a player from each side.";
    s.app.renderStatus();
    expect(s.words().textContent).toBe("Add a player from each side.");
    expect(s.menu.scrollTop).toBe(900);
    s.app.status = "";
    s.app.renderStatus();
    // The worker client's slow callback: no input at all.
    Object.assign(s.a.app, { working: true });
    s.app.renderStatus();
    expect(s.words().textContent).toBe("Working...");
    expect(s.menu.scrollTop).toBe(900);
    // Half off the top edge is not in sight either.
    Object.assign(s.a.app, { working: false });
    s.app.renderStatus();
    s.menu.scrollTop += s.topOf(4) + 20;
    const at = s.menu.scrollTop;
    s.app.status = "Waiting for the answer...";
    s.app.renderStatus();
    expect(s.menu.scrollTop).toBe(at);
  });

  it("on a phone a status that replaces another leaves the page alone: the bar did not grow", () => {
    const s = phoneBar();
    s.click(4);
    s.a.pump();
    s.app.status = "Add a player from each side.";
    s.app.renderStatus();
    for (const y of [900, s.menu.scrollTop]) {
      s.menu.scrollTop = y;
      s.app.status = `${s.app.status}.`;
      s.app.renderStatus();
      expect(s.menu.scrollTop).toBe(y);
    }
  });

  it("a scroll by the player between two quick clicks ends the double click guard, in the page or the roster's own list; the app's own scroll does not", () => {
    for (const where of ["page", "list"] as const) {
      const s = live(60);
      const y = s.topOf(2) + 10;
      const [a, b] = [s.row(2), s.row(3)].map((r) => (r.getAttribute("id") as string).replace("tr-user-", ""));
      s.click(2, 1000);
      if (where === "page") s.menu.scrollTop += ROW;
      else (s.menu.querySelector(".trade-scroll") as FakeEl).scrollTop += ROW;
      s.row(3).fire("click", { clientX: 50, clientY: y, timeStamp: 1180 });
      expect(s.t.offer.give, where).toEqual([a, b]);
    }
    // The hold's own scroll (60 px, for the grown offer) sits between these two clicks.
    const s = live(60);
    const y = s.topOf(2) + 10;
    s.click(2, 1000);
    expect(s.menu.scrollTop).toBe(60);
    s.row(3).fire("click", { clientX: 50, clientY: y, timeStamp: 1180 });
    expect(s.t.offer.give).toEqual([]);
  });

  it("the phone's bar is solid, and its status takes no room while empty but stays rendered for screen readers", () => {
    for (const { mode, env } of PHONES) {
      const bar = part(htmlFor(mode, 100), ["div", "draft-legend", "key-legend"]);
      expect(declaredValue(bar, "background", env)).toBe("var(--bg)");
      expect(declaredValue(bar, "position", env)).toBe("sticky");
      expect(lengthPx(el("p", ["status"], bar, undefined, { role: "status" }), "min-height", env)).toBe(0);
    }
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
    expect(/\.trade-frame \.key-legend > \[role="status"\]:empty \{([^}]*)\}/.exec(css)?.[1]?.trim()).toBe("position: absolute;");
    const desk = part({ tag: "html", classes: [], parent: null, inline: textScale(100) }, ["div", "draft-legend", "key-legend"]);
    expect(declaredValue(desk, "background", { width: 1280, height: 720 })).toContain("85%");
  });

  it("on a phone the answer to Propose comes into view", () => {
    const s = live(60);
    Object.assign(s.a.app, { phone: () => true });
    const app = s.a.app as unknown as { tradeAnswerDue: boolean; render: () => void };
    s.menu.scrollTop = 900;
    (s.t as { answer: unknown }).answer = { answer: { code: "valueTooLow" }, partner: s.t.offer.partner };
    const real = FakeEl.prototype.getBoundingClientRect;
    FakeEl.prototype.getBoundingClientRect = function (this: FakeEl) {
      return this.has("trade-answer") || this.has("trade-answer-body") ? { left: 0, right: 0, width: 0, top: 200 - s.menu.scrollTop, bottom: 230 - s.menu.scrollTop, height: 30 } : real.call(this);
    };
    Object.defineProperty(FakeEl.prototype, "offsetHeight", { configurable: true, writable: true, value: 30 });
    try {
      app.render();
      expect(s.menu.scrollTop).toBe(900);
      app.tradeAnswerDue = true;
      app.render();
      expect(s.menu.scrollTop).toBe(200);
    } finally {
      FakeEl.prototype.getBoundingClientRect = real;
      Reflect.deleteProperty(FakeEl.prototype, "offsetHeight");
    }
  });
});
