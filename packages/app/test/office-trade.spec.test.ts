// Spec tests for M6 A slice 3, Trade (docs/specs/m6a-screens-build.md, sections 4.7, 5 and 7, SA11 for
// trades, SA12 to SA14, SA17). Expected words come from the spec, expected rosters and limits from the
// worker's own answers. The App runs on the fake DOM over a real franchise worker.

import type { FranchiseState, PlayerView, TeamSummary, TradeAnswer, TradeOffer } from "@clipboard-football/shared";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { ClickPicker } from "../src/ui/click";
import { FocusTrail } from "../src/ui/overlay";
import { FakeEl, installFakeDom } from "./fake-dom";
import { html } from "./office-off.record";
import { ME, Rig, prepare, short, worker } from "./m5-roster-spec-support";

/** How the next franchise write goes: at once, failing, or held until the test settles it. */
const disk = vi.hoisted(() => ({ mode: "ok" as "ok" | "fail" | "hold", held: [] as ((ok: boolean) => void)[] }));
vi.mock("../src/ui/storage", async (orig) => ({
  ...(await orig<typeof import("../src/ui/storage")>()),
  writeFranchiseSave: () =>
    disk.mode === "ok" ? Promise.resolve() : disk.mode === "fail" ? Promise.reject(new Error("quota")) : new Promise<void>((yes, no) => disk.held.push((ok) => (ok ? yes() : no(new Error("quota"))))),
}));

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const prep = prepare();
/** The clock the code reads. A key sent by `key` comes 600 ms after the one before, as a person's would; `press` comes at once. */
let now = 10_000;
const stored = new Map<string, string>();

function make(office?: { moves: boolean; opinions: boolean }): FranchiseState {
  const w = worker(prep);
  w.want({ op: "create", seed: 31, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, ...(office === undefined ? {} : { office: { money: false, ...office } }) }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  return structuredClone(w.state);
}
let ON: FranchiseState;
let OPINIONS: FranchiseState;
let OFF: FranchiseState;
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) };
  ON = make({ moves: true, opinions: false });
  OPINIONS = make({ moves: true, opinions: true });
  OFF = make();
});
beforeEach(() => {
  disk.mode = "ok";
  disk.held.length = 0;
  stored.clear();
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

// ---------------------------------------------------------------- the worker

const summaryOf = (s: FranchiseState, team = ME): TeamSummary => worker(prep, s).want({ op: "teamSummary", teamId: team }, "teamSummary").summary;
const everyone = (t: TeamSummary): PlayerView[] => Object.values(t.positions).flatMap((p) => p.players);
const ids = (s: FranchiseState, team = ME): string[] => [...(s.rosters[team] as readonly string[])].sort();
const judge = (s: FranchiseState, offer: TradeOffer) => worker(prep, s).want({ op: "evaluateTrade", offer }, "trade").preview;
const propose = (s: FranchiseState, offer: TradeOffer) => worker(prep, s).want({ op: "proposeTrade", offer }, "tradeProposed");
const nameOf = (s: FranchiseState, id: string): string => (s.players.find((p) => p.id === id) as { name: string }).name;

/**
 * An offer the partner takes: `g` of the user's best for `w` of the partner's worst, with the cuts it
 * needs, the user's weakest. `skip` passes over partners.
 */
function taken(s: FranchiseState, g: number, w: number, skip = 0): TradeOffer {
  const mine = summaryOf(s);
  const over = Math.max(0, mine.playerCount - g + w - 53);
  const spare = (t: TeamSummary, used: Set<string>): PlayerView[] => Object.values(t.positions).flatMap((ps) => ps.players.slice(0, Math.max(0, ps.count - ps.min)).map((p) => p).filter((p) => !used.has(p.id)));
  const best = spare(mine, new Set()).sort((a, b) => b.overall - a.overall);
  let passed = 0;
  for (const partner of Object.keys(s.rosters).filter((t) => t !== ME)) {
    const theirs = summaryOf(s, partner);
    const low = Object.values(theirs.positions).flatMap((ps) => ps.players.slice(ps.min)).sort((a, b) => a.overall - b.overall);
    for (let gi = 0; gi < 6; gi++) {
      for (let wi = 0; wi < 6; wi += 2) {
        const give = best.slice(gi, gi + g).map((p) => p.id);
        const get = low.slice(wi, wi + w).map((p) => p.id);
        const cuts = everyone(mine).filter((p) => !give.includes(p.id)).sort((a, b) => a.overall - b.overall);
        const picked: string[] = [];
        for (const c of cuts) {
          if (picked.length === over) break;
          const ps = mine.positions[c.position];
          if (ps.count - 1 - picked.filter((id) => ps.players.some((p) => p.id === id)).length >= ps.min) picked.push(c.id);
        }
        const offer: TradeOffer = { partner, give, get, ...(picked.length === 0 ? {} : { cuts: picked }) };
        if (propose(s, offer).trade === null) continue;
        if (passed++ >= skip) return offer;
        gi = 6;
        break;
      }
    }
  }
  throw new Error(`no accepted ${g} for ${w}`);
}

// ---------------------------------------------------------------- the App

class Office extends Rig {
  readonly asked: FranchiseRequest[] = [];
  hold: FranchiseRequest["op"] | null = null;
  late: ToWorker[] = [];
  private forward!: (m: ToWorker) => void;
  constructor() {
    super(prep);
    const app = this.hh.app as unknown as { client: { send: (m: ToWorker) => void }; screenTrail: unknown };
    this.forward = app.client.send;
    app.client = {
      send: (m) => {
        if (m.t === "franchise") this.asked.push(structuredClone(m.req));
        if (m.t === "franchise" && m.req.op === this.hold) this.late.push(m);
        else this.forward(m);
      },
    };
    app.screenTrail = new FocusTrail();
  }
  async release(reversed = false): Promise<void> {
    this.hold = null;
    const late = this.late.splice(0);
    for (const m of reversed ? late.reverse() : late) {
      this.forward(m);
      this.pump();
    }
    await this.settle();
  }
  override async key(k: string): Promise<void> {
    now += 600;
    await super.key(k);
  }
  get offer(): { partner: string | null; give: string[]; get: string[]; cuts?: string[] } {
    return (this.stack.find((o) => o.id === "trade") as unknown as { t: { offer: Office["offer"] } }).t.offer;
  }
  marked(): string[] {
    return [...(this.offer.cuts ?? [])];
  }
  /** The page's markup, names and labels included. */
  page(): string {
    return html(this.frame());
  }
  propose(): { on: boolean; reason?: string } {
    return this.row("Space");
  }
  private side(): string {
    const f = this.frame().querySelector(".trade-side.focused") as FakeEl;
    return (f.querySelector(".trade-scroll") as FakeEl).attrs.get("data-side") as string;
  }
  private selected(): string | undefined {
    const f = this.frame().querySelector(".trade-side.focused") as FakeEl;
    return (f.querySelectorAll("tr") as unknown as FakeEl[]).find((tr) => tr.attrs.get("aria-selected") === "true")?.attrs.get("id");
  }
  private shown(side: string, id: string): boolean {
    return (this.frame().querySelectorAll("tr") as unknown as FakeEl[]).some((tr) => tr.attrs.get("id") === `tr-${side}-${id}`);
  }
  /** Enter on this man on this side of the Trade screen, by keys. */
  async toggle(side: "user" | "partner", id: string): Promise<void> {
    if (this.side() !== side) await this.key("ArrowRight");
    for (let u = 0; u < 3 && !this.shown(side, id); u++) await this.key("u");
    for (let i = 0; i < 40; i++) await this.key("ArrowUp");
    for (let i = 0; i < 40 && this.selected() !== `tr-${side}-${id}`; i++) await this.key("ArrowDown");
    expect(this.selected()).toBe(`tr-${side}-${id}`);
    await this.key("Enter");
  }
  async partner(teamId: string): Promise<void> {
    for (let k = 0; k < 40; k++) {
      if (this.top.id === "trade") {
        if (this.offer.partner === teamId) return;
        await this.key("p");
      }
      for (let i = 0; i < 40; i++) await this.key("ArrowUp");
      for (let i = 0; i < k; i++) await this.key("ArrowDown");
      await this.key("Enter");
    }
    throw new Error(`no partner ${teamId}`);
  }
  async trade(partner: string): Promise<void> {
    await this.hub();
    await this.key("5");
    await this.key("1");
    await this.partner(partner);
    expect(this.top.id).toBe("trade");
  }
  async build(o: TradeOffer): Promise<void> {
    await this.trade(o.partner);
    for (const id of o.give) await this.toggle("user", id);
    for (const id of o.get) await this.toggle("partner", id);
  }
  who(): FakeEl[] {
    return (this.frame().querySelectorAll("tr") as unknown as FakeEl[]).slice(1);
  }
  /** Enter on a man on Who goes. */
  async mark(id: string): Promise<void> {
    if (this.top.id !== "whoGoes") await this.key("c");
    expect(this.top.id).toBe("whoGoes");
    const list = this.who().map((tr) => tr.attrs.get("id"));
    expect(list).toContain(`who-${id}`);
    await this.key("Home");
    for (let i = 0; i < list.indexOf(`who-${id}`); i++) await this.key("ArrowDown");
    await this.key("Enter");
  }
  proposals(): TradeOffer[] {
    return this.asked.flatMap((q) => (q.op === "proposeTrade" ? [q.offer] : []));
  }
  record(): FranchiseState {
    return (this.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save;
  }
}
async function open(s: FranchiseState): Promise<Office> {
  const r = new Office();
  await r.load(s);
  return r;
}
const nick = (r: Office): string => (r.row("P") as { note?: string }).note as string;
const plural = (n: number): string => (n === 1 ? "player" : "players");

// ---------------------------------------------------------------- uneven trades

describe("SA12: every shape of trade, by keys alone", () => {
  it.each([
    ["53", 1, 2],
    ["53", 2, 1],
    ["53", 1, 3],
    ["53", 3, 1],
    ["52", 1, 3],
    ["52", 1, 2],
  ] as const)("at %s, %i for %i: Who goes, Propose, the roster, the save and a reload", async (at, g, w) => {
    let s = ON;
    if (at === "52") {
      const cut = summaryOf(ON).positions.WR.players.at(-1)?.id as string;
      const m = worker(prep, ON);
      m.want({ op: "makeMove", move: { sign: null, cut } }, "moveMade");
      s = structuredClone(m.state);
    }
    const n = ids(s).length;
    const o = taken(s, g, w);
    const over = Math.max(0, n - g + w - 53);
    expect(o.cuts?.length ?? 0).toBe(over);
    const r = await open(s);
    await r.build(o);
    expect(r.rows().length).toBe(7);
    if (over === 0) {
      expect(r.row("C")).toMatchObject({ on: false, reason: "nobody has to go" });
      await r.key("c");
      expect(r.top.id).toBe("trade");
    } else {
      expect(r.row("C")).toMatchObject({ on: true, note: `${over} to cut` });
      expect(r.propose()).toMatchObject({ on: false, reason: `choose ${over} ${plural(over)} to cut to stay at 53` });
      expect(r.text()).toContain(`Choose ${over} ${plural(over)} to cut to stay at 53.`);
      await r.key(" ");
      expect(r.proposals()).toEqual([]);
      for (const [i, id] of (o.cuts as string[]).entries()) {
        await r.mark(id);
        expect(r.top.id, "it closes when the last is marked").toBe(i + 1 < over ? "whoGoes" : "trade");
      }
      for (const id of o.cuts as string[]) {
        const p = everyone(summaryOf(s)).find((x) => x.id === id) as PlayerView;
        expect(r.text()).toContain(`${p.position} ${p.overall}`);
        expect(r.text()).toContain("You cut");
      }
    }
    const preview = judge(s, o);
    const end = n - g + w - over;
    if (end < 53) expect(r.text()).toContain(`You'd have ${end} players.`);
    else expect(r.text()).not.toMatch(/You'd have \d+ players\./);
    // Two names share a sentence: "They'd cut B. Thornbury and N. Sedgewick."
    const sentences = (kind: string): string => (r.text().match(new RegExp(`They'd ${kind} [A-Z]\\. .*?[a-z]\\.`, "g")) ?? []).join(" ");
    for (const m of preview.moves ?? []) if (m.teamId === o.partner) expect(sentences(m.kind), r.text()).toContain(short(nameOf(s, m.playerId)));
    expect(r.propose().on).toBe(true);
    await r.key(" ");
    expect(r.proposals()).toEqual([o]);
    expect("cuts" in (r.proposals()[0] as object)).toBe(over > 0);
    const want = [...ids(s).filter((id) => !o.give.includes(id) && !(o.cuts ?? []).includes(id)), ...o.get].sort();
    expect(ids(r.state)).toEqual(want);
    expect(want).toHaveLength(end);
    expect(ids(r.record())).toEqual(want);
    const seen = `${r.text()} ${r.status}`;
    expect(seen).toContain(`The trade is made.${over === 0 ? "" : " You cut "}`);
    for (const id of o.cuts ?? []) expect(seen).toContain(short(nameOf(s, id)));
    const again = await open(r.state);
    await again.hub();
    await again.key("5");
    expect((again.row("2") as { note?: string }).note).toBe(`${end} of 53 on your roster`);
  });
});

describe("SA9 for a trade: Who goes against evaluateTrade, position by position", () => {
  /** Three of their running backs for one receiver: RB over its most by one, two to cut. */
  function overFull(): TradeOffer {
    const partner = "T05";
    const rb = summaryOf(ON, partner).positions.RB.players;
    return { partner, give: [summaryOf(ON).positions.WR.players.at(-1)?.id as string], get: rb.slice(0, 3).map((p) => p.id) };
  }

  it("two to cut with a position over: a row is off exactly when no offer with him and the marks can be legal", async () => {
    const o = overFull();
    const mine = summaryOf(ON);
    expect(mine.positions.RB.count + 3).toBeGreaterThan(mine.positions.RB.max);
    const r = await open(ON);
    await r.build(o);
    await r.key("c");
    const pool = everyone(mine).filter((p) => !o.give.includes(p.id));
    expect(r.who().map((tr) => tr.attrs.get("id")).sort()).toEqual(pool.map((p) => `who-${p.id}`).sort());
    const legal = (cuts: string[]): boolean => !["invalidRoster"].includes(judge(ON, { ...o, cuts }).answer.code);
    const off = (tr: FakeEl): boolean => tr.attrs.get("aria-disabled") === "true";
    // First mark: off when no second man makes it legal. One man of each position stands for the second.
    const seconds = [...new Map(pool.map((p) => [p.position, p])).values(), ...mine.positions.RB.players];
    for (const tr of r.who()) {
      const id = (tr.attrs.get("id") as string).slice(4);
      const any = seconds.some((q) => q.id !== id && legal([id, q.id]));
      expect(off(tr), `first: ${id}`).toBe(!any);
    }
    // A man who isn't a running back marked first: the other cut has to be one.
    const first = pool.filter((p) => p.position === "WR").at(-1) as PlayerView;
    await r.mark(first.id);
    expect(r.top.id).toBe("whoGoes");
    for (const tr of r.who()) {
      const id = (tr.attrs.get("id") as string).slice(4);
      if (id === first.id) {
        expect([off(tr), tr.textContent.includes("You cut him")]).toEqual([false, true]);
        continue;
      }
      expect(off(tr), `second: ${id}`).toBe(!legal([first.id, id]));
      if (off(tr)) expect(tr.attrs.get("aria-label"), id).toMatch(/you need \d|you'd have \d+ [a-z ]+, the most is \d/);
    }
    const blocked = r.who().find(off) as FakeEl;
    await r.mark((blocked.attrs.get("id") as string).slice(4));
    expect(r.marked()).toEqual([first.id]);
    expect(r.status).toMatch(/you need \d|you'd have \d+ [a-z ]+, the most is \d/i);
  });

  it("marks follow the offer: fewer to cut, a marked man given, his mark replaced, another partner", async () => {
    const o = overFull();
    const mine = summaryOf(ON);
    const [a, b, c] = mine.positions.RB.players.slice(-3).map((p) => p.id) as [string, string, string];
    const r = await open(ON);
    await r.build(o);
    await r.mark(a);
    await r.mark(b);
    expect(r.top.id).toBe("trade");
    expect(r.marked()).toEqual([a, b]);
    // One more replaces the oldest.
    await r.mark(c);
    expect(r.marked()).toEqual([b, c]);
    if (r.top.id === "whoGoes") await r.key("Escape");
    // Enter on a marked man keeps him.
    await r.mark(c);
    expect(r.marked()).toEqual([b]);
    await r.mark(c);
    expect(r.marked()).toEqual([b, c]);
    // Over falls by one: the newest mark goes.
    await r.toggle("partner", o.get[2] as string);
    expect(r.marked()).toEqual([b]);
    expect(r.asked.filter((q) => q.op === "evaluateTrade").at(-1)).toMatchObject({ offer: { cuts: [b] } });
    // A marked man given loses his mark.
    await r.toggle("user", b);
    expect(r.marked()).toEqual([]);
    expect(r.offer.give).toContain(b);
    const last = r.asked.filter((q) => q.op === "evaluateTrade").at(-1) as { offer: TradeOffer };
    expect("cuts" in last.offer).toBe(false);
    expect(r.text()).not.toContain("You cut");
    // Another partner: nothing of the old offer's cuts is left.
    await r.toggle("user", b);
    await r.toggle("partner", o.get[2] as string);
    await r.mark(a);
    await r.mark(c);
    await r.partner("T07");
    expect(r.marked()).toEqual([]);
    expect(r.offer.get).toEqual([]);
    expect(r.row("C")).toMatchObject({ on: false, reason: "nobody has to go" });
    for (const q of r.asked) if (q.op === "evaluateTrade") for (const id of q.offer.cuts ?? []) expect(q.offer.give).not.toContain(id);
  });

  it("late previews of older offers, newest first, change nothing", async () => {
    const o = taken(ON, 1, 2);
    const r = await open(ON);
    await r.trade(o.partner);
    r.hold = "evaluateTrade";
    await r.toggle("user", o.give[0] as string);
    await r.toggle("partner", o.get[0] as string);
    await r.toggle("partner", o.get[1] as string);
    await r.release(true);
    expect(r.propose()).toMatchObject({ on: false, reason: "choose 1 player to cut to stay at 53" });
    expect(r.row("C")).toMatchObject({ on: true, note: "1 to cut" });
    await r.key(" ");
    expect(r.proposals()).toEqual([]);
  });

  it("his guy: cutting him warns as giving him does, and the hub asks for another", async () => {
    let s = ON;
    const o = taken(s, 1, 2);
    const view = worker(prep, s).want({ op: "trainingView" }, "training").view;
    const c = view.candidates.find((x) => x.playerId !== o.give[0] && x.starter && x.position === "WR" && x.star !== null) as { playerId: string; name: string };
    const w = worker(prep, s);
    w.fs.handle({ op: "setProject", playerId: c.playerId });
    w.fs.handle({ op: "trainProject", rating: w.want({ op: "trainingView" }, "training").view.project?.choices.find((x) => x.blocked === null)?.rating as string });
    s = structuredClone(w.state);
    const last = c.name.split(" ").slice(1).join(" ");
    const about = (r: Office): string[] => `${r.text()} ${r.status}`.match(new RegExp(`${last} is your guy[^.]*\\.`, "g")) ?? [];
    const r = await open(s);
    await r.trade(o.partner);
    await r.toggle("user", c.playerId);
    await r.toggle("partner", o.get[0] as string);
    const giving = about(r);
    expect(giving.length, r.text()).toBeGreaterThan(0);
    await r.toggle("user", c.playerId);
    await r.toggle("user", o.give[0] as string);
    await r.toggle("partner", o.get[1] as string);
    await r.mark(c.playerId);
    expect(about(r).length, `cut: ${r.text()}`).toBeGreaterThan(0);
    await r.key(" ");
    expect(ids(r.state)).not.toContain(c.playerId);
    await r.hub();
    expect(r.text()).toContain(`${last} is gone. Pick your guy`);
  });
});

// ---------------------------------------------------------------- the answers

describe("SA11: each trade answer's sentence", () => {
  const values = { gap: 1, margin: 1 } as unknown as object;
  const cases: [string, object, string[]][] = [
    ["needsCuts 2", { code: "needsCuts", count: 2, named: 0 }, ["Choose 2 players to cut to stay at 53."]],
    ["needsCuts 1", { code: "needsCuts", count: 1, named: 0 }, ["Choose 1 player to cut to stay at 53."]],
    ["needsCuts 0", { code: "needsCuts", count: 0, named: 1 }, ["This offer needs no cuts."]],
    ["cutsNotAllowed", { code: "badOffer", reason: "cutsNotAllowed", give: 1, get: 1, maxPerSide: 3 }, ["This offer can't be made."]],
    ["refused", { code: "refused", reason: "shortOfMargin" }, ["The $NICK say no.", "It doesn't add enough value for them."]],
    ["refused, other reason", { code: "refused", reason: "anyOtherReason" }, ["The $NICK say no.", "It doesn't add enough value for them."]],
    ["accepted, no numbers", { code: "accepted" }, ["The $NICK accept.", "The trade is made."]],
    ["valueTooLow", { code: "valueTooLow", ...values }, []],
    ["createsNeed", { code: "createsNeed", teamId: "T07", position: "WR", baseline: 70, startersBefore: 70, startersAfter: 60, shortfall: 10, maxDrop: 2 }, []],
    ["invalidRoster", { code: "invalidRoster", teamId: ME, position: "QB", count: 0, min: 1, max: 4 }, []],
    ["windowClosed", { code: "windowClosed", reason: "weekInProgress", openWeek: 1, afterWeek: 9 }, []],
    ["gameInProgress", { code: "gameInProgress", gameId: "g" }, []],
    ["notYourPlayer", { code: "notYourPlayer", playerId: "P0001", teamId: ME }, []],
    ["badOffer", { code: "badOffer", reason: "empty", give: 0, get: 0, maxPerSide: 3 }, []],
    ["noJerseyNumber", { code: "noJerseyNumber", teamId: ME, playerId: "P0001", position: "QB" }, []],
  ];
  it.each(cases)("%s", async (_name, answer, words) => {
    const r = await open(ON);
    const o = taken(ON, 1, 1);
    await r.build(o);
    const app = r.hh.app as unknown as { client: { send: (m: ToWorker) => void } };
    const real = app.client.send;
    let id: number | undefined;
    app.client.send = (m) => (m.t === "franchise" && m.req.op === "proposeTrade" ? void (id = m.id) : real(m));
    await r.key(" ");
    r.hh.call("onWorker", { t: "franchise", id, res: { op: "tradeProposed", answer: answer as TradeAnswer, trade: null } });
    await r.settle();
    const seen = `${r.text()} | ${r.status} | ${r.rows().map((x) => (x as { reason?: string }).reason ?? "").join(" | ")}`;
    for (const w of words) expect(seen).toContain(w.replace("$NICK", nick(r)));
    expect(seen).not.toMatch(/undefined|\bNaN\b|\[object|needsCuts|valueTooLow|notAsked|createsNeed|invalidRoster|windowClosed|gameInProgress|notYourPlayer|badOffer|cutsNotAllowed|noJerseyNumber|shortOfMargin|anyOtherReason/);
  });
});

// ---------------------------------------------------------------- the save

describe("a trade's save", () => {
  it.each([
    ["Space twice proposes once; a failed save puts everything back", false],
    ["a new offer started before the save fails waits: everything still goes back", true],
  ])("%s", async (_name, meddle) => {
    const o = taken(ON, 1, 2);
    const r = await open(ON);
    Object.assign(r.hh.app, { storage: true });
    await r.build(o);
    await r.mark(o.cuts?.[0] as string);
    const theirs = ids(ON, o.partner);
    disk.mode = "hold";
    // Past the half second after the last mark, as a person would be.
    now += 600;
    r.press(" ");
    r.press(" ");
    await r.settle();
    if (meddle) {
      // A new offer started before the save is known to fail.
      r.press(" ");
      await r.key("Enter");
      await r.key("u");
      await r.key("c");
    }
    expect(r.proposals()).toHaveLength(1);
    expect(r.top.id).toBe("trade");
    expect(disk.held).toHaveLength(1);
    for (const done of disk.held.splice(0)) done(false);
    disk.mode = "ok";
    // The rejection lands a tick later, and only then asks the worker to load the old save.
    await new Promise((done) => setTimeout(done, 0));
    await r.settle();
    expect(r.status).toBe("Couldn't save. The trade wasn't made.");
    expect(ids(r.state)).toEqual(ids(ON));
    expect(ids(r.state, o.partner)).toEqual(theirs);
    expect(ids(r.record())).toEqual(ids(ON));
    expect(r.state.trades ?? []).toEqual(ON.trades ?? []);
    expect([r.offer.partner, r.offer.give, r.offer.get, r.offer.cuts]).toEqual([o.partner, o.give, o.get, o.cuts]);
    expect(r.proposals()).toHaveLength(1);
    expect(r.propose().on).toBe(true);
    await r.key(" ");
    expect(r.proposals()).toHaveLength(2);
    expect(ids(r.state)).not.toContain(o.cuts?.[0]);
    for (const id of o.get) expect(ids(r.state)).toContain(id);
  });

  it("Space in the half second after the last mark proposes nothing, and proposes after it", async () => {
    const o = taken(ON, 1, 2);
    const r = await open(ON);
    await r.build(o);
    await r.mark(o.cuts?.[0] as string);
    expect(r.top.id).toBe("trade");
    for (const wait of [0, 400]) {
      now += wait;
      r.press(" ");
      await r.settle();
    }
    expect(r.proposals()).toEqual([]);
    expect(ids(r.state)).toEqual(ids(ON));
    now += 200;
    r.press(" ");
    await r.settle();
    expect(r.proposals()).toEqual([o]);
    expect(ids(r.state)).not.toContain(o.cuts?.[0]);
  });

  it("C opens Who goes; a held C does not", async () => {
    const o = taken(ON, 1, 2);
    const r = await open(ON);
    await r.build(o);
    for (const key of ["c", "C"]) {
      now += 600;
      r.hh.call("onKey", { key, repeat: true, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      await r.settle();
      expect(r.top.id, `held ${key}`).toBe("trade");
      await r.key(key);
      expect(r.top.id, key).toBe("whoGoes");
      await r.key("Escape");
    }
  });

  it("switch off: no Who goes, no uneven trade, no cuts sent", async () => {
    const r = await open(OFF);
    const mine = summaryOf(OFF);
    const theirs = summaryOf(OFF, "T07");
    await r.hub();
    await r.key("5");
    await r.partner("T07");
    await r.toggle("user", mine.positions.WR.players.at(-1)?.id as string);
    await r.toggle("partner", theirs.positions.WR.players.at(-1)?.id as string);
    await r.toggle("partner", theirs.positions.LB.players.at(-1)?.id as string);
    expect(r.rows().map((x) => x.action)).not.toContain("tradeCuts");
    expect(r.page()).not.toMatch(/Who goes|You cut|You'd have/);
    expect(r.propose().on).toBe(false);
    await r.key("c");
    await r.key(" ");
    expect(r.top.id).toBe("trade");
    expect(r.proposals()).toEqual([]);
    for (const q of r.asked) if (q.op === "evaluateTrade") expect("cuts" in q.offer).toBe(false);
  });
});

// ---------------------------------------------------------------- opinions on

describe("SA14: opinions on, through the worker", () => {
  const NEVER = /They gain|They lose|partnerGap|meterWord|\bgap\b|\bmargin\b|not asked|notAsked/i;
  it("before and after a no and a yes, even and uneven: nothing of theirs on the page, in status, speech or the log", async () => {
    const s = OPINIONS;
    const yes = taken(s, 1, 2);
    const mine = summaryOf(s);
    const theirs = summaryOf(s, yes.partner);
    const no: TradeOffer = { partner: yes.partner, give: [mine.positions.WR.players.at(-1)?.id as string], get: [theirs.positions.QB.players[0]?.id as string] };
    const answer = propose(s, no).answer as { code: string; reason?: string };
    expect(["refused", "createsNeed"]).toContain(answer.code);
    const r = await open(s);
    const scan = (when: string, before: boolean): void => {
      const all = [r.page(), r.status, r.spoken.join(" "), [...stored.values()].join(" ")].join(" \n ");
      expect(all, when).not.toMatch(NEVER);
      if (answer.reason !== undefined) expect(all, when).not.toContain(answer.reason);
      if (before) expect(`${r.text()} ${r.status}`, when).not.toMatch(/They'd (cut|sign)|They (cut|sign)/);
      if (r.top.id === "trade") {
        expect((r.frame().querySelectorAll(".meter-val") as unknown as FakeEl[]).length, when).toBeLessThanOrEqual(1);
        for (const m of r.page().matchAll(/aria-label="(Change in roster value[^"]*)"/g)) expect(m[1], when).toMatch(/^Change in roster value\. You: [a-z]* ?[\d.]+\.$/);
      }
    };
    await r.build(no);
    scan("preview", true);
    expect(r.propose().on).toBe(true);
    await r.key(" ");
    expect(r.proposals()).toEqual([no]);
    scan("after the no", true);
    if (answer.code === "refused") expect(`${r.text()} ${r.status}`).toContain("It doesn't add enough value for them.");
    r.spoken.length = 0;
    await r.partner("T00" === yes.partner ? "T01" : yes.partner);
    for (const id of r.offer.give.filter((x) => !yes.give.includes(x))) await r.toggle("user", id);
    for (const id of r.offer.get.filter((x) => !yes.get.includes(x))) await r.toggle("partner", id);
    for (const id of yes.give) await r.toggle("user", id);
    for (const id of yes.get) await r.toggle("partner", id);
    scan("uneven, unmarked", true);
    await r.mark(yes.cuts?.[0] as string);
    scan("uneven, marked", true);
    await r.key(" ");
    expect(r.proposals().at(-1)).toEqual(yes);
    scan("after the yes", false);
    const made = propose(s, yes);
    for (const m of made.moves ?? []) if (m.teamId === yes.partner) expect(`${r.text()} ${r.status}`).toMatch(new RegExp(`They ${m.kind === "cut" ? "cut" : "signed"} [^0-9]*${short(nameOf(s, m.playerId))}`));
    expect([...stored.values()].join(" ")).not.toMatch(NEVER);
    expect(ids(r.state)).not.toContain(yes.give[0]);
  });
});

// ---------------------------------------------------------------- touch

describe("SA17: an uneven trade by touch alone, past the half-second guard", () => {
  it("taps at once do nothing, taps after it mark and propose", async () => {
    const o = taken(ON, 1, 3);
    installFakeDom(390, 660);
    const g = globalThis as unknown as Record<string, unknown>;
    g["document"] = { ...(g["document"] as object), documentElement: new FakeEl("html") };
    g["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    try {
      const r = await open(ON);
      Object.assign(r.hh.app, { inputMode: "touch", lastPointer: "touch", clicks: new ClickPicker<unknown>() });
      type Find = (f: FakeEl) => FakeEl | undefined;
      const all = (f: FakeEl, sel: string): FakeEl[] => f.querySelectorAll(sel) as unknown as FakeEl[];
      const tap = async (find: Find, what: string): Promise<void> => {
        const frame = r.frame();
        const el = find(frame);
        expect(el, `${what} on ${r.top.id}`).toBeDefined();
        (r.hh.app as unknown as { root: { menu: FakeEl } }).root.menu.replaceChildren(frame);
        (g["document"] as Record<string, unknown>)["elementFromPoint"] = () => el;
        const e = { button: 0, pointerType: "touch", clientX: 0, clientY: 0, target: el, preventDefault: () => undefined };
        r.hh.call("onRowPointerDown", e);
        r.hh.call("onRowPointerUp", e);
        el?.fire("click", { detail: 1 });
        await r.settle();
      };
      const wait = (): void => void (now += 600);
      const key = (k: string): Find => (f) => all(f, "button").find((b) => b.attrs.get("data-key") === k);
      const row = (id: string): Find => (f) => all(f, "tr").find((tr) => tr.attrs.get("id") === id);
      /** A player's line on a side, stepping that side's unit control until it is there. */
      const line = async (side: "user" | "partner", id: string): Promise<void> => {
        for (let u = 0; u < 3 && row(`tr-${side}-${id}`)(r.frame()) === undefined; u++) await tap(key("U"), "Unit");
        if (row(`tr-${side}-${id}`)(r.frame()) === undefined) await tap(key("Tab"), "Other side");
        for (let u = 0; u < 3 && row(`tr-${side}-${id}`)(r.frame()) === undefined; u++) await tap(key("U"), "Unit");
        await tap(row(`tr-${side}-${id}`), `${side} ${id}`);
      };
      await tap(key("5"), "Front office");
      await tap(key("1"), "Trades");
      for (let k = 0; k < 40; k++) {
        const lines = all(r.frame(), "tr").filter((tr) => tr.attrs.get("id") !== undefined);
        const buttons = lines.length > 0 ? lines : all(r.frame(), "tbody tr");
        await tap(() => buttons[k], "a partner");
        if (r.top.id === "trade" && r.offer.partner === o.partner) break;
        if (r.top.id === "trade") await tap(key("P"), "Partner");
      }
      expect(r.offer.partner).toBe(o.partner);
      for (const id of o.give) await line("user", id);
      for (const id of o.get) await line("partner", id);
      expect([r.offer.give, r.offer.get]).toEqual([o.give, o.get]);
      const [a, b] = o.cuts as [string, string];
      wait();
      await tap(key("C"), "Who goes");
      await tap(row(`who-${a}`), "a man at once");
      expect(r.marked()).toEqual([]);
      wait();
      await tap(row(`who-${a}`), "first man");
      expect(r.marked()).toEqual([a]);
      await tap(row(`who-${a}`), "the same man at once");
      expect(r.marked()).toEqual([a]);
      wait();
      await tap(row(`who-${b}`), "second man");
      expect(r.top.id).toBe("trade");
      await tap(key("Space"), "Propose at once");
      expect(r.proposals()).toEqual([]);
      wait();
      await tap(key("Space"), "Propose");
      expect(r.proposals()).toEqual([o]);
      expect(ids(r.state)).toEqual([...ids(ON).filter((x) => !o.give.includes(x) && x !== a && x !== b), ...o.get].sort());
    } finally {
      installFakeDom(1280, 720);
    }
  });
});
