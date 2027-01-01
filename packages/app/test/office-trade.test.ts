// Uneven trades (docs/specs/m6a-screens-build.md, slice 3): Who goes for a trade, the trade screen with
// opinions on, and a trade whose save fails, over a real franchise worker. SA11 (trades) to SA14, SA17, SA19.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { POSITIONS, type FranchiseState, type PlayerView, type TeamSummary, type TradeAnswer, type TradePreview } from "@clipboard-football/shared";
import { tradeWhoLines, type MyTeam } from "../src/ui/office";
import { ClickPicker } from "../src/ui/click";
import { answerLines, answerOff, cutsNote, emptyOffer, fitCuts, keepOnRoster, markCut, overBy, ownGap, partnerHidden, tradeOffer, type OfferDraft } from "../src/ui/trade";
import { FakeEl, installFakeDom } from "./fake-dom";
import { ME, prepare, short, worker, type Prep, type Worker } from "./m5-roster-spec-support";
import { OfficeRig } from "./office-off.record";

vi.setConfig({ testTimeout: 400_000, hookTimeout: 240_000 });

interface Front {
  offer: OfferDraft;
  side: "user" | "partner";
  sel: Record<"user" | "partner", number>;
  user: TeamSummary | null;
  partner: TeamSummary | null;
  preview?: TradePreview | null;
  answer: { answer: TradeAnswer; extra?: readonly string[] } | null;
}

let prep: Prep;
/** Week 1 with roster moves on and 53 men. */
let plain: FranchiseState;
/** The same league with opinions on too. */
let opinions: FranchiseState;

beforeAll(() => {
  installFakeDom(1280, 720);
  prep = prepare();
  const make = (office: { moves: boolean; opinions?: boolean }): FranchiseState => {
    const w = worker(prep);
    w.want({ op: "create", seed: 32, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office } as Parameters<Worker["want"]>[0], "opened");
    w.want({ op: "setAutoDraft", on: true }, "draft");
    w.want({ op: "runDraft" }, "draft");
    return structuredClone(w.state);
  };
  plain = make({ moves: true });
  opinions = make({ moves: true, opinions: true });
});

const sum = (s: FranchiseState, teamId: string): TeamSummary => worker(prep, s).want({ op: "teamSummary", teamId }, "teamSummary").summary;
const everyone = (t: TeamSummary): PlayerView[] => POSITIONS.flatMap((p) => t.positions[p].players);
const front = (r: OfficeRig): Front => r.stack.find((o) => o.id === "trade")?.["t"] as Front;
const lines = (r: OfficeRig): { p: PlayerView }[] => r.hh.call("tradeSideLines", front(r), front(r).side);
const who = (r: OfficeRig): { p: PlayerView; off: string | null; cut?: boolean }[] => r.hh.call("whoLines", r.top);
const proposed = (r: OfficeRig): unknown[] => r.asked.filter((q) => q.op === "proposeTrade").map((q) => (q as { offer: unknown }).offer);
/** Later than a second press of the last key could be: his next one counts. */
const later = (r: OfficeRig): void => void Object.assign(r.hh.app, { cutAt: null });
const press = async (r: OfficeRig, k: string, repeat = false): Promise<void> => {
  r.hh.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  await r.settle();
};

/** From a fresh app to the trade screen with a partner, by keys. */
async function toTrade(s: FranchiseState, partner?: string): Promise<OfficeRig> {
  const r = (await new OfficeRig(prep).load(structuredClone(s))) as OfficeRig;
  await r.key("5");
  await r.key("1");
  expect(r.top.id).toBe("tradePartner");
  const order = r.hh.call<{ teamId: string }[]>("partnerOrder").map((x) => x.teamId);
  for (let i = 0; i < Math.max(0, order.indexOf(partner ?? "")); i++) await r.key("ArrowDown");
  await r.key("Enter");
  expect(r.top.id).toBe("trade");
  return r;
}
/** Puts the highlight on a man on either roster, by keys. */
async function onto(r: OfficeRig, side: "user" | "partner", id: string): Promise<void> {
  if (front(r).side !== side) await r.key("ArrowRight");
  for (let i = 0; i < 6 && !lines(r).some((l) => l.p.id === id); i++) await r.key("u");
  await r.key("Home");
  for (let i = lines(r).findIndex((l) => l.p.id === id); i > 0; i--) await r.key("ArrowDown");
  expect(lines(r)[front(r).sel[side]]?.p.id).toBe(id);
}
async function add(r: OfficeRig, side: "user" | "partner", ...ids: string[]): Promise<void> {
  for (const id of ids) {
    await onto(r, side, id);
    Object.assign(r.hh.app, { cutAt: null });
    await r.key("Enter");
  }
}
/** Marks a man on Who goes. */
async function mark(r: OfficeRig, id: string): Promise<void> {
  if (r.top.id === "trade") await r.key("c");
  expect(r.top.id).toBe("whoGoes");
  await r.key("Home");
  for (let i = who(r).findIndex((l) => l.p.id === id); i > 0; i--) await r.key("ArrowDown");
  await r.key("Enter");
  if (r.top.id === "trade") later(r);
}
/** Everything he can see, hear or that is kept. */
const said = (r: OfficeRig): string => [r.html(), r.status, ...r.spoken, JSON.stringify(r.hh.call("screenModel"))].join("\n");

/** A partner and men for a trade they take: his best man for their worst at positions with room to spare. */
function deal(s: FranchiseState, give: number, get: number): { partner: string; give: string[]; get: string[]; cut: string[] } {
  const mine = sum(s, ME);
  const spare = (t: TeamSummary): PlayerView[] => POSITIONS.flatMap((p) => t.positions[p].players.slice(t.positions[p].min));
  const over = Math.max(0, get - give);
  for (const team of s.teams.filter((t) => t.id !== ME)) {
    const theirs = spare(sum(s, team.id)).sort((a, b) => a.overall - b.overall).slice(0, get);
    for (const best of [...everyone(mine)].sort((a, b) => b.overall - a.overall).slice(0, 12)) {
      const gives = [best, ...spare(mine).filter((p) => p.id !== best.id).slice(0, give - 1)].map((p) => p.id);
      const cut = spare(mine).filter((p) => !gives.includes(p.id) && p.position !== best.position).slice(-over || 99).slice(0, over).map((p) => p.id);
      const offer = { partner: team.id, give: gives, get: theirs.map((p) => p.id), ...(over > 0 ? { cuts: cut } : {}) };
      if (worker(prep, s).want({ op: "proposeTrade", offer }, "tradeProposed").answer.code === "accepted") return { partner: team.id, give: gives, get: offer.get, cut };
    }
  }
  throw new Error("nobody takes it");
}

describe("SA11: every trade answer has its sentence", () => {
  const nick = (): string => "Comets";
  const off = (a: unknown): string | null => answerOff(a as TradeAnswer, ME, nick, 53);
  it("the new codes", () => {
    expect(off({ code: "needsCuts", count: 2, named: 0 })).toBe("Choose 2 players to cut to stay at 53.");
    expect(off({ code: "needsCuts", count: 1, named: 0 })).toBe("Choose 1 player to cut to stay at 53.");
    expect(off({ code: "needsCuts", count: 0, named: 1 })).toBe("This offer needs no cuts.");
    expect(off({ code: "badOffer", reason: "cutsNotAllowed" })).toBe("This offer can't be made.");
    expect(off({ code: "notAsked" })).toBeNull();
    expect(answerLines({ code: "notAsked" } as TradeAnswer, "Comets")).toBeNull();
    expect(answerLines({ code: "accepted" } as TradeAnswer, "Comets")).toEqual({ result: "The Comets accept.", body: "The trade is made." });
    expect(answerLines({ code: "accepted", gap: 3, valueBefore: 1, valueAfter: 4 } as TradeAnswer, "Comets", ["You cut R. Pell."])?.body).toBe("Their roster value rises. The trade is made. You cut R. Pell.");
  });
  it("a refusal reads the same whatever its reason", () => {
    const codes = ["injury", "opinionGive", "opinionGet", "style", "contender", "noRosterSpot", "value"];
    const read = codes.map((code) => JSON.stringify(answerLines({ code: "refused", reason: { code } } as unknown as TradeAnswer, "Comets")));
    expect(new Set(read)).toEqual(new Set([JSON.stringify({ result: "The Comets say no.", body: "It doesn't add enough value for them." })]));
  });
});

describe("the offer's marks", () => {
  const o = (give: string[], get: string[], cuts?: string[]): OfferDraft => ({ partner: "T06", give, get, ...(cuts === undefined ? {} : { cuts }) });
  const at = (playerCount: number): TeamSummary => ({ playerCount }) as TeamSummary;
  it("SA13: never more than needed, none on a man given, the newest dropped first", () => {
    expect([overBy(o(["a"], ["x", "y"]), at(53), 53), overBy(o(["a", "b"], ["x"]), at(53), 53), overBy(o(["a"], ["x", "y"]), at(52), 53), overBy(o([], ["x"]), null, 53)]).toEqual([1, 0, 0, 0]);
    expect(fitCuts(o(["a"], [], ["b", "c"]), 1).cuts).toEqual(["b"]);
    expect(fitCuts(o(["b"], [], ["b", "c"]), 1).cuts).toEqual(["c"]);
    const same = o(["a"], ["x"]);
    expect(fitCuts(same, 0)).toBe(same);
    expect(markCut(markCut(o(["a"], []), "b", 1), "c", 1).cuts).toEqual(["c"]);
    expect(markCut(o(["a"], [], ["b"]), "b", 1).cuts).toEqual([]);
    expect(markCut(o(["a"], []), "b", 0).cuts).toBeUndefined();
    expect(tradeOffer(o(["a"], ["x"], []))).not.toHaveProperty("cuts");
    expect(tradeOffer(emptyOffer("T06"))).not.toHaveProperty("cuts");
    const roster = { positions: Object.fromEntries(POSITIONS.map((p) => [p, { players: p === "QB" ? [{ id: "a" }] : [] }])) } as unknown as TeamSummary;
    expect(keepOnRoster(o(["a"], [], ["gone"]), roster, null)).toMatchObject({ offer: { cuts: [] }, gone: [] });
  });
  it("the row's note: how many to cut, then who", () => {
    const p = (name: string): PlayerView => ({ name }) as PlayerView;
    expect([cutsNote([], 1), cutsNote([p("Ray Pell")], 2), cutsNote([p("Ray Pell")], 1)]).toEqual(["1 to cut", "R. Pell, 1 to cut", "R. Pell"]);
  });
  it("hides the partner exactly when the preview has no number for them", () => {
    const v = (partner: unknown): TradePreview => ({ values: { user: { gap: 2 }, partner } }) as unknown as TradePreview;
    expect([partnerHidden(v(null)), partnerHidden(v({ gap: 1 })), partnerHidden(null), partnerHidden(undefined)]).toEqual([true, false, false, false]);
    expect([ownGap(v(null)), ownGap(v({ gap: 1 })), ownGap(null)]).toEqual([2, null, null]);
  });
});

describe("SA9 for a trade: Who goes marks a man off exactly when the worker refuses him", () => {
  it("one over, over every man on his roster and several offers", () => {
    const mine = sum(plain, ME);
    const seen = new Set<string>();
    for (const team of plain.teams.filter((t) => t.id !== ME).slice(0, 6)) {
      const theirs = sum(plain, team.id);
      const user: MyTeam = { summary: mine };
      for (const [i, pos] of (["RB", "TE", "WR"] as const).entries()) {
        const gets = theirs.positions[pos].players.slice(-2);
        const give = mine.positions[(["QB", "S", "TE"] as const)[i] as "QB"].players.at(-1) as PlayerView;
        const o: OfferDraft = { partner: team.id, give: [give.id], get: gets.map((p) => p.id) };
        const w = worker(prep, plain);
        for (const l of tradeWhoLines(user, o, gets, 1)) {
          const a = w.want({ op: "evaluateTrade", offer: { ...o, partner: team.id, cuts: [l.p.id] } }, "trade").preview.answer;
          const his = a.code === "invalidRoster" && JSON.stringify(a).includes(`"${ME}"`);
          expect(l.off !== null, `${pos} from ${team.id}, ${l.p.position} goes: ${JSON.stringify(a)} against ${String(l.off)}`).toBe(his);
          seen.add(his ? "off" : "on");
        }
      }
    }
    expect(seen).toEqual(new Set(["on", "off"]));
  });
});

describe("SA12: uneven trades at 53, by keys", () => {
  it.each([[1, 2, 53], [2, 1, 52], [1, 3, 53]])("%i for %i", async (give, get, after) => {
    const d = deal(plain, give, get);
    const r = await toTrade(plain, d.partner);
    expect(r.row("C")).toMatchObject({ label: "Who goes?", on: false, reason: "nobody has to go" });
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    if (d.cut.length > 0) {
      expect(r.row("Space").on).toBe(false);
      expect(r.text()).toContain(`Choose ${d.cut.length} player${d.cut.length === 1 ? "" : "s"} to cut to stay at 53.`);
      expect(r.row("C")).toMatchObject({ on: true, note: `${d.cut.length} to cut` });
      await r.key(" ");
      expect(proposed(r)).toEqual([]);
      for (const id of d.cut) {
        expect(proposed(r)).toEqual([]);
        await mark(r, id);
      }
      const cut = everyone(sum(plain, ME)).filter((p) => d.cut.includes(p.id));
      expect(r.top.id).toBe("trade");
      expect(r.text()).toContain("You cut: ");
      for (const p of cut) expect(r.text()).toContain(`${short(p.name)}, ${p.position} ${p.overall}`);
    } else expect(r.text()).toContain("You'd have 52 players.");
    expect(r.row("Space").on).toBe(true);
    await r.key(" ");
    expect(proposed(r)).toEqual([{ partner: d.partner, give: d.give, get: d.get, ...(d.cut.length === 0 ? {} : { cuts: d.cut }) }]);
    const roster = r.state.rosters[ME] as readonly string[];
    expect(roster).toHaveLength(after);
    for (const id of [...d.give, ...d.cut]) expect(roster).not.toContain(id);
    for (const id of d.get) expect(roster).toContain(id);
    expect(r.text()).toContain("The trade is made.");
    if (d.cut.length > 0) expect(r.text()).toMatch(/The trade is made\. You cut [A-Z]/);
    expect(front(r).offer.cuts ?? []).toEqual([]);
    // The highlight is on a man still there.
    expect(lines(r)[front(r).sel[front(r).side]]).toBeDefined();
  });
});

describe("SA13: changing the offer", () => {
  it("a partner change, a player taken out and a marked man given leave no stale mark", async () => {
    const d = deal(plain, 1, 3);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    for (const id of d.cut) await mark(r, id);
    expect(front(r).offer.cuts).toEqual(d.cut);
    await add(r, "partner", d.get[2] as string);
    expect(front(r).offer.cuts).toEqual([d.cut[0]]);
    expect(r.asked.filter((q) => q.op === "evaluateTrade").at(-1)).toMatchObject({ offer: { cuts: [d.cut[0]] } });
    await add(r, "partner", d.get[2] as string);
    await add(r, "user", d.cut[0] as string);
    expect(front(r).offer.give).toContain(d.cut[0]);
    expect(front(r).offer.cuts).toEqual([]);
    await mark(r, d.cut[1] as string);
    expect(front(r).offer.cuts).toEqual([d.cut[1]]);
    // Another partner: his own men stay in the offer, theirs go, and nobody has to be cut.
    await r.key("p");
    expect(r.top.id).toBe("tradePartner");
    await r.key(r.top["sel"] === 0 ? "ArrowDown" : "Home");
    await r.key("Enter");
    expect(front(r).offer).toMatchObject({ give: [...d.give, d.cut[0]], get: [], cuts: [] });
    expect(r.asked.filter((q) => q.op === "evaluateTrade").every((q) => new Set(["give", "cuts"].flatMap((k) => (q as unknown as { offer: Record<string, string[] | undefined> }).offer[k] ?? [])).size === ["give", "cuts"].flatMap((k) => (q as unknown as { offer: Record<string, string[] | undefined> }).offer[k] ?? []).length)).toBe(true);
  });

  it("another mark replaces the oldest, and Enter on a marked man keeps him", async () => {
    const d = deal(plain, 1, 2);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    await r.key("c");
    const [a, b] = who(r).filter((l) => l.off === null).map((l) => l.p.id) as [string, string];
    await mark(r, a);
    await mark(r, b);
    expect(front(r).offer.cuts).toEqual([b]);
    await r.key("c");
    expect(r.row("Enter").label).toBe("Keep him");
    expect(r.text()).toContain("You cut him");
    await mark(r, b);
    expect([r.top.id, front(r).offer.cuts]).toEqual(["whoGoes", []]);
    expect(r.row("Enter").label).toBe("Cut him");
    // One held Enter does nothing more.
    await press(r, "Enter", true);
    expect(front(r).offer.cuts).toEqual([]);
  });

  it("a late preview of an older offer neither turns on Propose nor shows its numbers", async () => {
    const d = deal(plain, 1, 2);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    const [a, b] = [d.cut[0] as string, everyone(sum(plain, ME)).filter((p) => p.position === "WR" && !d.give.includes(p.id)).at(-1)?.id as string];
    await mark(r, a);
    expect(r.row("Space").on).toBe(true);
    r.holdBack = "evaluateTrade";
    await mark(r, b);
    expect([front(r).preview, r.row("Space").on]).toEqual([undefined, false]);
    // Unmarked again, then the reply to the marked offer comes in: only the last one asked counts.
    const { previewId } = front(r) as unknown as { previewId: number };
    await add(r, "partner", d.get[1] as string);
    r.hh.call("onTradeReply", "tradePreview", { op: "trade", preview: { answer: { code: "accepted" }, values: null, after: null } }, previewId);
    expect([front(r).preview, r.row("Space").on]).toEqual([undefined, false]);
    r.release();
    await r.settle();
    expect(r.row("Space").on).toBe(true);
    expect(front(r).preview).toMatchObject({ answer: r.replies.filter((x) => x.op === "trade").map((x) => (x as { preview: TradePreview }).preview).at(-1)?.answer });
  });
});

describe("SA14: a franchise with opinions on", () => {
  it("preview, no, need, yes and uneven, with nothing of theirs before Propose and no reason after a no", async () => {
    const seen = new Set<string>();
    const [mine, partner] = [everyone(sum(opinions, ME)), "T06"];
    const theirs = everyone(sum(opinions, partner));
    const by = (ps: PlayerView[], up: boolean): PlayerView[] => [...ps].sort((a, b) => (up ? a.overall - b.overall : b.overall - a.overall));
    const spareQb = theirs.filter((p) => p.position === "QB");
    const [bad, good, low, high] = [by(mine, true)[0], by(mine, false)[0], by(theirs, true)[0], by(theirs, false)[0]].map((p) => p?.id as string) as [string, string, string, string];
    const offers: [string[], string[]][] = [[[bad], [high]], [[good], [low]], [[good], by(theirs, true).slice(0, 2).map((p) => p.id)], [by(mine, false).filter((p) => p.position !== "QB").slice(0, 1).map((p) => p.id), spareQb.map((p) => p.id).slice(0, 3)], [by(mine, false).slice(0, 2).map((p) => p.id), [low]]];
    // Their best man at a position for his worst there: a no, whatever the reason.
    for (const pos of ["WR", "CB", "DL", "OL"] as const) offers.push([[by(mine.filter((p) => p.position === pos), true)[0]?.id as string], [by(theirs.filter((p) => p.position === pos), false)[0]?.id as string]]);
    for (const [give, get] of offers) {
      const r = await toTrade(opinions, partner);
      const log: unknown[] = [];
      const app = r.hh.app as unknown as { tradeLog: (e: unknown) => void };
      const real = Reflect.get(Object.getPrototypeOf(r.hh.app) as object, "tradeLog") as (e: unknown) => void;
      app.tradeLog = (e) => {
        log.push(e);
        real.call(r.hh.app, e);
      };
      await add(r, "user", ...give);
      await add(r, "partner", ...get);
      for (let i = 0; i < 3 && (r.top.id === "whoGoes" || (r.row("C").on && !/^[A-Z]\./.test(r.row("C").note ?? ""))); i++) {
        if (r.top.id === "trade") await r.key("c");
        await mark(r, who(r).find((l) => l.off === null && l.cut !== true)?.p.id as string);
      }
      const { preview } = front(r);
      expect(preview?.values?.partner ?? null).toBeNull();
      const nick = r.hh.call<string>("seasonNick", partner);
      const before = `${r.text()}\n${r.html()}\n${r.status}\n${r.spoken.join("\n")}`;
      expect(before).not.toMatch(/They gain|They lose|No change|They'd|they'd|They go from|They cut|They sign/);
      expect(r.text()).toContain("What they need to say yes is not shown.");
      if (preview?.values != null) expect(r.html()).toMatch(/aria-label="Change in roster value\. You: [^"]*\d\.?"/);
      // The men they would cut or sign are named nowhere but in their own roster's list.
      for (const m of preview?.moves ?? []) if (m.teamId === partner && m.kind === "sign") expect(before).not.toContain(m.playerId);
      if (!r.row("Space").on) continue;
      r.spoken.length = 0;
      await r.key(" ");
      const reply = r.replies.filter((x) => x.op === "tradeProposed").at(-1) as { answer: TradeAnswer; moves?: readonly { teamId: string }[] };
      seen.add(reply.answer.code);
      expect(JSON.stringify(log)).not.toMatch(/partnerGap|meterWord|reason|margin/);
      if (reply.answer.code === "refused") {
        expect(r.spoken).toEqual([`The ${nick} say no. It doesn't add enough value for them.`]);
        expect(said(r)).not.toMatch(/injur(y|ies) risk|contend|opinion|style of|undefined/);
        expect(r.row("Space").on).toBe(true);
        expect(r.text()).not.toMatch(/They'd/);
      } else if (reply.answer.code === "accepted") {
        expect(r.spoken[0]).toMatch(new RegExp(`^The ${nick} accept\\. The trade is made\\.`));
        if ((reply.moves ?? []).some((m) => m.teamId === partner)) {
          expect(r.text()).toMatch(/They (cut|signed) [A-Z]/);
          seen.add("their moves");
        }
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(["accepted", "refused"]));
  });
});

describe("a trade whose save fails", () => {
  it("puts both teams, the picks and the cuts back, says so, and works the next time", async () => {
    const d = deal(plain, 1, 2);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    await mark(r, d.cut[0] as string);
    const was = structuredClone(front(r).offer);
    const teams = structuredClone([front(r).user, front(r).partner]);
    const record = (): FranchiseState => (r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save;
    let fail: (() => void) | null = null;
    const real = r.hh.app["storeFranchise"];
    Object.assign(r.hh.app, {
      storeFranchise: (_save: unknown, failed: () => string) => {
        fail = () => void Object.assign(r.hh.app, { status: failed() });
      },
    });
    await r.key(" ");
    expect(r.state.rosters[ME]).not.toContain(d.give[0]);
    expect(front(r).offer.give).toEqual([]);
    expect(fail).not.toBeNull();
    (fail as unknown as () => void)();
    expect(r.status).toBe("Couldn't save. The trade wasn't made.");
    // Pressed on the undone trade: dropped.
    r.press(" ");
    await r.settle();
    expect(r.top.id).toBe("trade");
    expect(proposed(r)).toHaveLength(1);
    expect([r.state.rosters[ME], r.state.rosters[d.partner]]).toEqual([plain.rosters[ME], plain.rosters[d.partner]]);
    expect(front(r).offer).toEqual(was);
    expect([front(r).user, front(r).partner]).toEqual(teams);
    expect(front(r).answer).toBeNull();
    expect(r.text()).not.toContain("The trade is made.");
    expect(r.status).toBe("Couldn't save. The trade wasn't made.");
    expect(record().rosters[ME]).toEqual(plain.rosters[ME]);
    Object.assign(r.hh.app, { storeFranchise: real });
    expect(r.row("Space").on).toBe(true);
    await r.key(" ");
    expect(r.state.rosters[ME]).not.toContain(d.give[0]);
    expect(proposed(r)).toHaveLength(2);
    expect(r.hh.call("holdAction", r.top, "hubPlay")).toBe(false);
  });

  it("a no leaves nothing held", async () => {
    const r = await toTrade(plain, "T06");
    const best = everyone(sum(plain, "T06")).sort((a, b) => b.overall - a.overall)[0] as PlayerView;
    const worst = everyone(sum(plain, ME)).filter((p) => p.position === best.position).at(-1) as PlayerView;
    await add(r, "user", worst.id);
    await add(r, "partner", best.id);
    if (r.row("Space").on) await r.key(" ");
    expect(proposed(r)).toHaveLength(1);
    expect(r.text()).toContain("say no.");
    expect(r.hh.call("holdAction", r.top, "hubPlay")).toBe(false);
  });
});

describe("a second press of the key that cut or marked a man", () => {
  /** On a clock the test moves. */
  async function clocked(run: (wait: (ms: number) => void) => Promise<void>): Promise<void> {
    let now = 50_000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      await run((ms) => void (now += ms));
    } finally {
      clock.mockRestore();
    }
  }
  /** Tab to a legend button, or a row, and press a key on it. */
  const focus = (r: OfficeRig, key: string): void => {
    const el = (r.frame().querySelectorAll("button") as unknown as FakeEl[]).find((b) => b.attrs.get("data-key") === key) as FakeEl;
    (r.hh.app as unknown as { root: { menu: FakeEl } }).root.menu.replaceChildren(el);
    (document as unknown as { activeElement: unknown }).activeElement = el;
    Object.assign(r.hh.app, { tabFocus: true });
  };
  const blur = (r: OfficeRig): void => {
    (document as unknown as { activeElement: unknown }).activeElement = null;
    Object.assign(r.hh.app, { tabFocus: false });
  };

  it.each([" ", "Enter", "1", "p", "u", "c", "s"])("Who goes for a trade, then %j 180 ms later does nothing; after half a second it works", async (k) => {
    await clocked(async (wait) => {
      const d = deal(plain, 1, 2);
      const r = await toTrade(plain, d.partner);
      await add(r, "user", ...d.give);
      await add(r, "partner", ...d.get);
      await r.key("c");
      wait(600);
      await r.key("Home");
      for (let i = who(r).findIndex((l) => l.p.id === d.cut[0]); i > 0; i--) await r.key("ArrowDown");
      focus(r, "Enter");
      await r.key(" ");
      blur(r);
      expect([r.top.id, front(r).offer.cuts]).toEqual(["trade", d.cut]);
      const was = structuredClone([front(r).offer, (front(r) as unknown as { unit: unknown }).unit]);
      wait(180);
      await r.key(k);
      expect([r.top.id, [front(r).offer, (front(r) as unknown as { unit: unknown }).unit], proposed(r)]).toEqual(["trade", was, []]);
      wait(400);
      await r.key(" ");
      expect(proposed(r)).toHaveLength(1);
    });
  });

  it("the press that opens Who goes, pressed again, marks nobody", async () => {
    await clocked(async (wait) => {
      const d = deal(plain, 1, 2);
      const r = await toTrade(plain, d.partner);
      await add(r, "user", ...d.give);
      await add(r, "partner", ...d.get);
      focus(r, "C");
      await r.key(" ");
      blur(r);
      wait(180);
      await r.key("Enter");
      expect([r.top.id, front(r).offer.cuts ?? []]).toEqual(["whoGoes", []]);
      wait(400);
      await r.key("Enter");
      expect([r.top.id, front(r).offer.cuts?.length]).toEqual(["trade", 1]);
    });
  });

  it("a key button the keyboard reached is pressed once, with no click of its own besides", async () => {
    const r = await toTrade(plain, "T06");
    const was = structuredClone((front(r) as unknown as { unit: Record<string, number> }).unit);
    focus(r, "U");
    const el = document.activeElement as unknown as FakeEl;
    let clicks = 0;
    el.addEventListener("click", () => void clicks++);
    await r.key(" ");
    blur(r);
    expect([(front(r) as unknown as { unit: Record<string, number> }).unit, clicks]).toEqual([{ ...was, user: (was["user"] ?? 0) + 1 }, 0]);
  });

  it("the sheet's Cut him, then Space or a letter 180 ms later opens nothing", async () => {
    for (const k of [" ", "m", "Enter"])
      await clocked(async (wait) => {
        const r = (await new OfficeRig(prep).load(structuredClone(plain))) as OfficeRig;
        await r.key("3");
        await r.key("ArrowDown");
        await r.key("Enter");
        await r.key("c");
        expect(r.top.id).toBe("moveSheet");
        wait(600);
        await r.key("1");
        expect([r.top.id, r.state.rosters[ME]?.length]).toEqual(["fRoster", 52]);
        wait(180);
        await r.key(k);
        expect([r.top.id, r.asked.filter((q) => q.op === "makeMove" || q.op === "moveUpDepth").length]).toEqual(["fRoster", 1]);
        wait(400);
        await r.key("Enter");
        expect(r.top.id).toBe("fCard");
      });
  });
});

describe("from Propose until the trade is saved", () => {
  /** Proposed and accepted, its save not answered yet. */
  async function saving(): Promise<{ r: OfficeRig; d: ReturnType<typeof deal>; was: OfferDraft; settle: (ok: boolean) => Promise<void> }> {
    const d = deal(plain, 1, 2);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    await mark(r, d.cut[0] as string);
    const was = structuredClone(front(r).offer);
    let end: (ok: boolean) => void = () => undefined;
    const real = r.hh.app["storeFranchise"];
    Object.assign(r.hh.app, {
      storeFranchise: (_save: unknown, failed: () => string, done: () => void) => {
        end = (ok) => {
          Object.assign(r.hh.app, { storeFranchise: real });
          if (ok) done();
          else Object.assign(r.hh.app, { status: failed() });
        };
      },
    });
    await r.key(" ");
    expect(r.text()).toContain("The trade is made.");
    return {
      r, d, was,
      settle: async (ok) => {
        end(ok);
        await r.settle();
      },
    };
  }
  const WORDS = "Couldn't save. The trade wasn't made.";

  it("no trade action works, Who goes can't open, the highlight moves, and a failure gives back the exact offer", async () => {
    const { r, d, was, settle } = await saving();
    const after = structuredClone(front(r).offer);
    const sent = r.asked.length;
    for (const k of ["Enter", "Tab", "ArrowRight", "u", "c", "p", " "]) {
      await r.key(k);
      expect([r.top.id, front(r).offer, front(r).side], k).toEqual(["trade", after, "user"]);
      if (k !== "Tab") expect(r.status, k).toMatch(/still working on the trade\.$/i);
    }
    for (const x of ["P", "Enter", "Tab", "U", "C", "Space"]) r.hh.call("pick", x);
    expect([r.top.id, front(r).offer, r.asked.length]).toEqual(["trade", after, sent]);
    const sel = front(r).sel.user;
    await r.key(sel === 0 ? "ArrowDown" : "ArrowUp");
    expect(front(r).sel.user).not.toBe(sel);
    await settle(false);
    expect(front(r).offer).toEqual(was);
    // The preview and the rosters asked about again are in: nothing has taken the words' place.
    expect(front(r).preview?.answer).toBeDefined();
    expect([r.status, r.spoken.at(-1)]).toEqual([WORDS, WORDS]);
    expect(r.state.rosters[ME]).toEqual(plain.rosters[ME]);
    await r.key("ArrowDown");
    expect(r.status).toBe("");
    await r.key(" ");
    expect(proposed(r)).toHaveLength(2);
    expect(proposed(r)[1]).toEqual({ partner: d.partner, give: d.give, get: d.get, cuts: d.cut });
  });

  it("once it is saved the actions work, and nothing says it is still working", async () => {
    const { r, settle } = await saving();
    await r.key("u");
    expect(r.status).toBe("Still working on the trade.");
    await settle(true);
    expect(r.status).toBe("");
    await r.key("Enter");
    expect(front(r).offer.give).toHaveLength(1);
  });

  it("Back works: a failure shows where he is, and Trades opens on the offer once", async () => {
    const { r, was, settle } = await saving();
    await r.key("Escape");
    expect(r.top.id).toBe("office");
    await settle(false);
    expect([r.top.id, r.status, r.spoken.at(-1)]).toEqual(["office", WORDS, WORDS]);
    await r.key("1");
    expect([r.top.id, front(r).offer, r.row("Space").on]).toEqual(["trade", was, true]);
    expect(front(r).user?.playerCount).toBe(53);
    await r.key("Escape");
    await r.key("1");
    expect(r.top.id).toBe("tradePartner");
  });

  it("Back before the answer: the answer shows where he is", async () => {
    const r = await toTrade(plain, "T06");
    const best = everyone(sum(plain, "T06")).filter((p) => p.position === "WR").sort((a, b) => b.overall - a.overall)[0] as PlayerView;
    await add(r, "user", everyone(sum(plain, ME)).filter((p) => p.position === "WR").at(-1)?.id as string);
    await add(r, "partner", best.id);
    r.holdBack = "proposeTrade";
    await r.key(" ");
    await r.key("Escape");
    expect(r.top.id).toBe("office");
    r.release();
    await r.settle();
    expect(r.status).toMatch(/say no\. It doesn't add enough value for them\.$/);
    await r.key("1");
    expect(r.top.id).toBe("tradePartner");
  });
});

describe("over 53, said once", () => {
  it("the page shows the sentence once, the status stays empty until an off press, and speech says it once each time he goes over", async () => {
    const d = deal(plain, 1, 3);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", d.get[0] as string);
    r.spoken.length = 0;
    const one = "Choose 1 player to cut to stay at 53.";
    await add(r, "partner", d.get[1] as string);
    expect([r.status, r.text().split(one).length - 1, r.spoken.filter((x) => x === one).length]).toEqual(["", 1, 1]);
    await r.key(" ");
    expect(r.status).toContain("hoose 1 player to cut");
    await add(r, "partner", d.get[1] as string);
    await add(r, "partner", d.get[1] as string);
    expect(r.spoken.filter((x) => x === one)).toHaveLength(2);
    // Two over: one man marked leaves the same sentence, not said again.
    await add(r, "partner", d.get[2] as string);
    await mark(r, d.cut[0] as string);
    expect(r.spoken.filter((x) => x === "Choose 2 players to cut to stay at 53.")).toHaveLength(1);
  });
});

describe("SA17: touch alone, on a phone", () => {
  type Find = (f: FakeEl) => FakeEl | undefined;
  it("a 1 for 2 at 53, each tap doubled", async () => {
    const d = deal(plain, 1, 2);
    installFakeDom(390, 660);
    const g = globalThis as unknown as Record<string, unknown>;
    g["document"] = { ...(g["document"] as object), documentElement: new FakeEl("html") };
    g["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    let now = 10_000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const r = (await new OfficeRig(prep).load(structuredClone(plain))) as OfficeRig;
      Object.assign(r.hh.app, { inputMode: "touch", lastPointer: "touch", clicks: new ClickPicker<unknown>() });
      const tap = async (find: Find, what: string): Promise<void> => {
        const frame = r.frame();
        const el = find(frame);
        expect(el, `${what} on ${r.top.id}`).toBeDefined();
        await at(el, frame);
      };
      const at = async (el: FakeEl | undefined, frame: FakeEl): Promise<void> => {
        (r.hh.app as unknown as { root: { menu: FakeEl } }).root.menu.replaceChildren(frame);
        (g["document"] as Record<string, unknown>)["elementFromPoint"] = () => el;
        const e = { button: 0, pointerType: "touch", clientX: 0, clientY: 0, target: el, preventDefault: () => undefined };
        r.hh.call("onRowPointerDown", e);
        r.hh.call("onRowPointerUp", e);
        el?.fire("click", { detail: 1 });
        await r.settle();
      };
      const button = (key: string): Find => (f) => (f.querySelectorAll("button") as unknown as FakeEl[]).find((b) => b.attrs.get("data-key") === key);
      const row = (id: string): Find => (f) => (f.querySelectorAll("tr") as unknown as FakeEl[]).find((tr) => tr.attrs.get("id") === id);
      const wait = (): void => void (now += 600);
      await tap(button("5"), "Front office");
      wait();
      await tap(button("1"), "Trade");
      const order = r.hh.call<{ teamId: string }[]>("partnerOrder").map((x) => x.teamId);
      r.top["sel"] = order.indexOf(d.partner);
      await r.hh.call("choosePartner", front(r), d.partner);
      await r.settle();
      if (r.top.id === "tradePartner") r.hh.call("back");
      const side = async (s: "user" | "partner", ids: string[]): Promise<void> => {
        if (front(r).side !== s) await tap(button("Tab"), "their roster");
        for (const id of ids) {
          for (let i = 0; i < 6 && !lines(r).some((l) => l.p.id === id); i++) await tap(button("U"), "Unit");
          await tap(row(`tr-${s}-${id}`), "a man");
          expect([...front(r).offer.give, ...front(r).offer.get]).toContain(id);
          wait();
        }
      };
      await side("user", d.give);
      await side("partner", d.get);
      await tap(button("C"), "Who goes");
      expect(r.top.id).toBe("whoGoes");
      // The second tap of the one that opened it.
      await tap(row(`who-${d.cut[0] as string}`), "a man at once");
      expect([r.top.id, front(r).offer.cuts ?? []]).toEqual(["whoGoes", []]);
      wait();
      await tap(row(`who-${d.cut[0] as string}`), "the man");
      expect([r.top.id, front(r).offer.cuts]).toEqual(["trade", [d.cut[0]]]);
      // The second tap lands on the trade screen: on any of its rows, or a man.
      for (const key of ["Space", "P", "C", "Tab", "U"]) await tap(button(key), key);
      const other = lines(r).find((l) => ![...d.give, ...d.get].includes(l.p.id))?.p.id as string;
      await tap(row(`tr-${front(r).side}-${other}`), "a man at once");
      expect([r.top.id, front(r).offer, proposed(r)]).toEqual(["trade", { partner: d.partner, give: d.give, get: d.get, cuts: [d.cut[0]] }, []]);
      wait();
      await tap(button("Space"), "Propose");
      expect(r.state.rosters[ME]).toHaveLength(53);
      expect(r.state.rosters[ME]).not.toContain(d.cut[0]);
    } finally {
      clock.mockRestore();
      installFakeDom(1280, 720);
    }
  });

  it("two to cut: the second tap on a man never takes his mark off", async () => {
    const d = deal(plain, 1, 3);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    await mark(r, d.cut[0] as string);
    expect(r.top.id).toBe("whoGoes");
    await press(r, "Enter");
    expect(front(r).offer.cuts).toEqual([d.cut[0]]);
    // Nor does the second Enter behind the last mark add or drop a player.
    await mark(r, d.cut[1] as string);
    expect(r.top.id).toBe("trade");
    Object.assign(r.hh.app, { cutAt: performance.now() });
    const was = structuredClone(front(r).offer);
    await press(r, "Enter");
    expect(front(r).offer).toEqual(was);
  });
});

describe("SA19: each state in words", () => {
  it("in the offer, you cut him, and can't go", async () => {
    const d = deal(plain, 1, 2);
    const r = await toTrade(plain, d.partner);
    await add(r, "user", ...d.give);
    await add(r, "partner", ...d.get);
    await mark(r, d.cut[0] as string);
    const label = (id: string): string => (r.frame().querySelectorAll("tr") as unknown as FakeEl[]).find((tr) => tr.attrs.get("id") === id)?.attrs.get("aria-label") ?? "";
    await onto(r, "user", d.cut[0] as string);
    expect(label(`tr-user-${d.cut[0] as string}`)).toMatch(/You cut him\.$/);
    await onto(r, "user", d.give[0] as string);
    expect(label(`tr-user-${d.give[0] as string}`)).toContain("In the offer.");
    await r.key("c");
    expect(label(`who-${d.cut[0] as string}`)).toContain("You cut him");
    const no = who(r).find((l) => l.off !== null);
    if (no !== undefined) expect(label(`who-${no.p.id}`)).toContain(no.off as string);
    expect(who(r).map((l) => l.p.id)).not.toContain(d.give[0]);
  });
});
