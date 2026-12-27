// The M5 roster screens (docs/specs/m5-rosters-design.md): Roster, the player card, the hub's note,
// the injury line, week results, your guy hurt and the trade screen. The words come from the design.
// The App runs over a real FranchiseSession in Node; an injury that is rare in a real league is put in
// the save, and the worker works everything out from it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, InjuryNotice, PlayerInjury, PlayerView, Position, TeamSummary } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker, RosterFacts, TeamHealth, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import * as L from "../src/ui/lineup";
import type { ScreenModel, ScreenRow } from "../src/ui/screens";
import { pendingKey, pendingPlay } from "../src/ui/pending";
import { creditText } from "../src/ui/training";
import type { PlayEvent } from "../src/engine/types";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const ME = "T00";
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

const nothing = (): unknown => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });
const short = (name: string): string => `${name.charAt(0)}. ${name.split(" ").slice(1).join(" ")}`;
/** RD8: no body part, and nothing that ties stamina or tiredness to how he plays. */
const BANNED = /\b(knee|ankle|shoulder|hamstring|concussion|head|foot|leg|arm|hand|back injury|tired|fatigue|fresh|slower|worse|weaker)\b/i;

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;
function worker(save?: FranchiseState): { readonly fs: FranchiseSession; want<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> } {
  const out: FromWorker[] = [];
  const fs = new FranchiseSession(prepared, (m) => void out.push(structuredClone(m)));
  const want = <O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> => {
    fs.handle(structuredClone(req));
    const m = out.pop();
    if (m?.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
    return m.res as Reply<O>;
  };
  if (save !== undefined) want({ op: "load", save }, "opened");
  return { fs, want };
}

let season: FranchiseState;
/** The same league two weeks in, all simmed, its own injuries taken out. */
let later: FranchiseState;
beforeAll(() => {
  const w = worker();
  w.want({ op: "create", seed: 31, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  season = structuredClone(w.fs.current as FranchiseState);
  w.want({ op: "simTo", week: 3 }, "sim");
  const s = structuredClone(w.fs.current) as FranchiseState & { injuries?: unknown };
  delete s.injuries;
  later = s;
});

const team = (s: FranchiseState, id = ME): TeamSummary => worker(structuredClone(s)).want({ op: "teamSummary", teamId: id }, "teamSummary").summary;
const at = (s: FranchiseState, p: Position): readonly PlayerView[] => team(s).positions[p].players;
/** `later` with these men hurt in the user's week 2 game, for so many games. */
function hurt(...men: readonly (readonly [string, number])[]): FranchiseState {
  const g = later.season.results.find((r) => r.week === 2 && (r.home === ME || r.away === ME)) as { gameId: string; week: number };
  const injuries: PlayerInjury[] = men.map(([playerId, gamesOut]) => ({ playerId, gameId: g.gameId, week: g.week, gamesOut }));
  return { ...structuredClone(later), injuries };
}

class Rig {
  readonly g = simGame(1, "away");
  readonly hh = appHarness({ matchup: this.g.matchup, human: this.g.human, settings: {} });
  readonly fs = new FranchiseSession(prepared, (m: FromWorker) => this.hh.call("onWorker", structuredClone(m)));
  private readonly held: { id?: number; req: FranchiseRequest }[] = [];
  readonly spoken: string[] = [];
  constructor() {
    const send = (m: ToWorker): void => {
      if (m.t === "franchise") this.held.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
    };
    Object.assign(this.hh.app, {
      game: null, stack: [{ id: "title" }], client: { send }, storage: false, hasSave: false, checking: false, pressed: null, queue: Promise.resolve(),
      render: () => undefined, renderStatus: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, applyMode: () => undefined, wait: () => Promise.resolve(), persist: () => undefined,
      say: (t: string) => void this.spoken.push(t),
      intro: null, flights: nothing(), animator: nothing(), screenTrail: { open: () => undefined, close: () => 0 }, reducedQuery: { matches: true },
    });
  }
  pump(): void {
    for (let q = this.held.shift(); q !== undefined; q = this.held.shift()) {
      expect(isToWorker({ t: "franchise", ...q })).toBe(true);
      this.fs.handle(structuredClone(q.req), q.id);
    }
  }
  async settle(): Promise<void> {
    do {
      this.pump();
      await (this.hh.app as unknown as { queue: Promise<void> }).queue;
    } while (this.held.length > 0);
  }
  press(k: string): void {
    this.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  }
  async key(k: string): Promise<void> {
    this.press(k);
    await this.settle();
  }
  async load(save: FranchiseState): Promise<this> {
    this.fs.handle({ op: "load", save: structuredClone(save) });
    this.hh.call("storeFranchise", structuredClone(save));
    this.hh.call("openHub");
    await this.settle();
    return this;
  }
  get stack(): ({ id: string } & Record<string, unknown>)[] {
    return this.hh.app["stack"] as unknown as ({ id: string } & Record<string, unknown>)[];
  }
  get top(): { id: string } & Record<string, unknown> {
    return this.stack.at(-1) as { id: string } & Record<string, unknown>;
  }
  get status(): string {
    return this.hh.call<string>("statusText");
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  rows(): readonly ScreenRow[] {
    const { rows } = this.hh.call<ScreenModel>("screenModel");
    // RD1, on every screen a test here looks at.
    expect(rows.length, this.top.id).toBeLessThanOrEqual(7);
    return rows;
  }
  row(k: string): ScreenRow {
    const r = this.rows().find((x) => x.key === k);
    if (r === undefined) throw new Error(`no row ${k} on ${this.top.id}`);
    return r;
  }
  frame(): FakeEl {
    const f = this.hh.call<FakeEl>("menuFrame");
    expect(f.textContent).not.toMatch(BANNED);
    return f;
  }
  /** The roster's lines as they read: Pos, Depth (with its tag), Name, OVR, Snaps. */
  lines(): string[][] {
    return (this.frame().querySelectorAll("tr") as unknown as FakeEl[]).slice(1).map((tr) => {
      const c = [...(tr.children as unknown as FakeEl[])].map((x) => x.textContent.trim());
      return [c[0], c[1], c[3], c[4], c[5]] as string[];
    });
  }
  /** Moves the roster's highlight to a player. */
  async to(id: string): Promise<void> {
    const n = this.hh.call<{ p: { id: string } }[]>("rosterLines", this.top).findIndex((l) => l.p.id === id);
    if (n < 0) throw new Error("not on this unit");
    await this.key("Home");
    for (let i = 0; i < n; i++) await this.key("ArrowDown");
  }
}

describe("Roster: the order, snaps and the two keys", () => {
  it("a new franchise reads 1st, 2nd, 3rd with snaps to the nearest 5%, and an old one reads as before", async () => {
    const r = await new Rig().load(season);
    await r.key("3");
    expect(r.rows().map((x) => `${x.key} ${x.label}`)).toEqual(["1 Unit", "V Season stats", "Enter Player card", "M Move up", "A Automatic", "Esc Back"]);
    const facts = r.top["facts"] as RosterFacts;
    const wr = at(season, "WR");
    const lines = r.lines().filter((l) => l[0] === "WR");
    expect(lines.map((l) => l[1])).toEqual(wr.map((_p, i) => ["1st", "2nd", "3rd"][i] ?? `${i + 1}th`));
    lines.forEach((l, i) => {
      const share = facts.snaps?.[wr[i]?.id as string] as number;
      expect(l[4]).toMatch(/^\d+%$/);
      expect(Number.parseInt(l[4] as string, 10) % 5).toBe(0);
      expect(Math.abs(Number.parseInt(l[4] as string, 10) / 100 - share)).toBeLessThanOrEqual(0.025 + 1e-9);
    });
    expect(r.frame().textContent).toContain("Snaps: about how much he'll play.");
    expect(r.status).toBe("QB: automatic, best overall first.");

    const old = structuredClone(season) as FranchiseState & { settings: { roster?: unknown }; stamina?: unknown };
    delete old.settings.roster;
    delete old.stamina;
    const o = await new Rig().load(old);
    await o.key("3");
    expect(o.rows().map((x) => x.key)).toEqual(["1", "V", "Enter", "Esc"]);
    expect(o.lines()[0]?.[1]).toBe("Starter");
    expect(o.frame().textContent).not.toMatch(/Snaps|Your order/);
    expect(o.status).toBe("");
    await o.key("Enter");
    expect(o.rows().map((x) => x.key)).toEqual(["Left", "Right", "Esc"]);
    expect(o.frame().textContent).not.toMatch(/Stamina|Plays about/);
  });

  it("RD2, RD10: M swaps two places and follows him, A undoes it, on the roster and on his card, and it is saved", async () => {
    const r = await new Rig().load(season);
    const [a, b, c] = at(season, "RB") as [PlayerView, PlayerView, PlayerView];
    await r.key("3");
    await r.to(c.id);
    await r.key("m");
    expect(r.status).toBe(`${short(c.name)} is now 2nd at RB. ${short(b.name)} is 3rd.`);
    expect(r.spoken.at(-1)).toBe(r.status);
    expect(at(r.state, "RB").slice(0, 3).map((p) => p.id)).toEqual([a.id, c.id, b.id]);
    expect(r.state.depth?.RB?.slice(0, 3)).toEqual([a.id, c.id, b.id]);
    expect(((r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save.depth)).toEqual(r.state.depth);
    // The highlight went with him: M again makes him first.
    await r.key("M");
    expect(r.status).toBe(`${short(c.name)} is now 1st at RB. ${short(a.name)} is 2nd.`);
    expect(r.row("M")).toMatchObject({ on: false, reason: "already first" });
    expect(r.lines().filter((l) => l[0] === "RB").slice(0, 2).map((l) => l[1])).toEqual(["1st Your order", "2nd"]);
    await r.key("ArrowDown");
    expect(r.status).toBe("RB: your order. A goes back to automatic.");
    await r.key("a");
    expect(r.status).toBe("RB: automatic, best overall first.");
    expect(r.state.depth).toBeUndefined();
    expect(at(r.state, "RB")).toEqual(at(season, "RB"));
    expect(r.row("A")).toMatchObject({ on: false, reason: "already automatic" });

    // The same on the card, by its rows alone (a tap opens it).
    await r.to(b.id);
    await r.key("Enter");
    expect(r.rows().map((x) => x.label)).toEqual(["Previous player", "Next player", "Move up", "Automatic", "Back"]);
    r.hh.call("pick", "M");
    await r.settle();
    expect(at(r.state, "RB")[0]?.id).toBe(b.id);
    expect(((r.top["players"] as PlayerView[])[r.top["index"] as number] as PlayerView).id).toBe(b.id);
    expect(r.row("M")).toMatchObject({ on: false, reason: "already first" });
    r.hh.call("pick", "A");
    await r.settle();
    expect(at(r.state, "RB")).toEqual(at(season, "RB"));
  });

  it("Back from his card asks for his line, and a change made on the card leaves the page where it is", async () => {
    const r = await new Rig().load(season);
    await r.key("3");
    await r.to(at(season, "RB")[1]?.id as string);
    await r.key("Enter");
    const app = r.hh.app as unknown as Record<string, unknown>;
    app["revealPending"] = false;
    r.hh.call("pick", "M");
    await r.settle();
    expect(app["revealPending"]).toBe(false);
    r.hh.call("pick", "Esc");
    expect(r.top.id).toBe("fRoster");
    expect(app["revealPending"]).toBe(true);
    expect((r.hh.call<{ p: { id: string } }[]>("rosterLines", r.top)[r.top["sel"] as number] as { p: { id: string } }).p.id).toBe(at(season, "RB")[1]?.id);
  });

  it("the click that follows a tap on Back doesn't open the line that comes up under the finger", async () => {
    const r = await new Rig().load(season);
    await r.key("3");
    const line = (): FakeEl => r.frame().querySelector("tbody tr") as unknown as FakeEl;
    const app = r.hh.app as unknown as Record<string, unknown>;
    app["pressedOn"] = { id: "fCard" };
    line().fire("click", { detail: 1 });
    expect(r.top.id).toBe("fRoster");
    app["pressedOn"] = r.top;
    line().fire("click", { detail: 1 });
    expect(r.top.id).toBe("fCard");
  });

  it("the reasons M and A are off: one man there, a game in progress, the season over; other teams and Pick your guy don't have them", async () => {
    const r = await new Rig().load(season);
    await r.key("3");
    await r.key("ArrowLeft");
    const k = at(season, "K");
    if (k.length === 1) expect(r.row("M").reason).toBe("no one else at K");
    const w = worker(structuredClone(season));
    w.want({ op: "startUserGame" }, "userGame");
    const busy = await new Rig().load(w.fs.current as FranchiseState);
    await busy.key("3");
    for (const key of ["M", "A"]) expect(busy.row(key)).toMatchObject({ on: false, reason: "finish or quit your game first" });
    const facts = { depth: true, hurt: [], order: { byUser: [], closed: "seasonOver" } } as unknown as RosterFacts;
    const wr = at(season, "WR");
    expect(L.orderKeys(facts, wr, wr[1])).toEqual({ move: "your season is over", auto: "your season is over" });
    r.hh.call("openRoster", "T05");
    await r.settle();
    expect(r.rows().map((x) => x.key)).toEqual(["1", "V", "Enter", "Esc"]);
    expect(r.lines()[0]?.slice(1, 2)).toEqual(["1st"]);
    r.hh.call("openRoster", ME, true);
    await r.settle();
    expect(r.rows().map((x) => x.key)).toEqual(["1", "Enter", "Esc"]);
  });

  it("two quick presses move him two places, and a save that fails shows the old order", async () => {
    const r = await new Rig().load(season);
    const rb = at(season, "RB");
    await r.key("3");
    await r.to(rb[2]?.id as string);
    const app = r.hh.app as unknown as Record<string, unknown>;
    const real = (app["storeFranchise"] as (...a: unknown[]) => void).bind(app);
    const waiting: (() => void)[] = [];
    app["storeFranchise"] = (s: unknown, failed: () => string, written: () => void) => void waiting.push(() => real(s, failed, written));
    await r.key("m");
    await r.key("m");
    expect(r.status).toBe("Saving the order.");
    waiting.shift()?.();
    await r.settle();
    expect(at(r.state, "RB")[0]?.id).toBe(rb[2]?.id);
    waiting.shift()?.();
    await r.settle();

    const before = at(r.state, "RB").map((p) => p.id);
    let words = "";
    app["storeFranchise"] = (_s: unknown, failed: () => string) => void (words = failed());
    await r.key("a");
    expect(words).toBe("Couldn't save the order.");
    expect(at(r.state, "RB").map((p) => p.id)).toEqual(before);
    expect(r.lines().filter((l) => l[0] === "RB")[0]?.[1]).toBe("1st Your order");
  });

  it("a save that fails on the roster opened from the draft recap says so there", async () => {
    const r = await new Rig().load(season);
    const rb = at(season, "RB").map((p) => p.id);
    // As the recap leaves it: the draft room is still open behind the roster.
    const room = { view: null, note: null as string | null };
    Object.assign(r.hh.app["fr"] as unknown as object, { room });
    r.hh.app["stack"] = [{ id: "title" }, { id: "draftRecap" }] as never;
    r.hh.call("openRoster", ME);
    await r.settle();
    await r.to(rb[1] as string);
    // Storage that refuses the write: there is no IndexedDB here.
    r.hh.app["storage"] = true as never;
    await r.key("m");
    await vi.waitFor(async () => {
      await r.settle();
      expect(r.status).toBe("Couldn't save the order.");
    });
    expect(r.top.id).toBe("fRoster");
    expect(room.note).toBeNull();
    expect(at(r.state, "RB").map((p) => p.id)).toEqual(rb);
  });

  it("RD3: the next game fields the order shown", async () => {
    const r = await new Rig().load(season);
    const qb = at(season, "QB");
    await r.key("3");
    await r.to(qb[1]?.id as string);
    await r.key("m");
    const w = worker(structuredClone(r.state));
    let step = w.want({ op: "startUserGame" }, "userGame");
    const side = step.human;
    for (let n = 0; n < 60; n++) step = w.want({ op: "answerUserGame", answer: scriptedAnswer(step.request as DecisionRequest) }, "userGame");
    const first = w.fs as unknown as { game: { session: { run: { events: GameEvent[] } } } };
    const onField = first.game.session.run.events.flatMap((e) => (e.t === "play" && e.before.possession === side && ["run", "pass"].includes(e.play.kind) ? [(e.play.detail as { onField: { offense: { QB: string[] } } }).onField.offense.QB] : []));
    expect(onField.length).toBeGreaterThan(0);
    expect(onField[0]).toEqual([qb[1]?.id]);
  });
});

describe("Injuries between games", () => {
  it("RD7: Roster, the card, the hub, Trade and the offer agree on games out", async () => {
    const [a, b, c] = at(later, "RB") as [PlayerView, PlayerView, PlayerView];
    const r = await new Rig().load(hurt([a.id, 3]));
    expect(r.row("3").note).toBe("1 out, 1 starter");
    await r.key("3");
    const rb = r.lines().filter((l) => l[0] === "RB");
    expect(rb.slice(0, 3).map((l) => [l[1], l[2]])).toEqual([["Out 3 games", short(a.name)], ["1st", short(b.name)], ["2nd", short(c.name)]]);
    expect(rb[0]?.[4]).toBe("");
    await r.to(b.id);
    await r.key("m");
    expect(r.status).toBe(`No change until ${short(a.name)} is back.`);
    await r.key("a");
    await r.to(a.id);
    await r.key("Enter");
    const card = r.frame().textContent;
    expect(card).toContain("Out 3 games");
    expect(card).toContain("Stamina");
    expect(card).toContain("Higher stamina keeps him on the field longer.");
    expect(card).not.toContain("Plays about");
    await r.key("ArrowRight");
    expect(r.frame().textContent).toMatch(/Plays about \d+% of snaps/);

    await r.key("Escape");
    await r.key("Escape");
    await r.key("5");
    await r.key("Enter");
    expect(r.top.id).toBe("trade");
    const t = r.top["t"] as { offer: { give: string[] } };
    expect(r.frame().textContent).toContain("Out 3 games");
    t.offer = { ...t.offer, give: [a.id] };
    expect(r.frame().textContent).toContain(`${short(a.name)}, RB ${a.overall}. Out 3 games. Worth less until he's back.`);
  });

  it("too few healthy: Plays hurt, and why", async () => {
    const s = at(later, "S");
    const min = team(later).positions.S.min;
    const r = await new Rig().load(hurt(...s.slice(0, s.length - min + 1).map((p, i) => [p.id, i + 1] as const)));
    expect(r.row("3").note).toMatch(/^1 plays hurt/);
    await r.key("3");
    await r.key("ArrowRight");
    const lines = r.lines().filter((l) => l[0] === "S");
    const share = lines[0]?.[4];
    const at1 = lines.findIndex((l) => l[1] === "Plays hurt");
    expect(at1).toBe(0);
    await r.to(s[at1]?.id as string);
    const only = `Only ${min - 1} healthy safeties, and`;
    expect(r.status).toBe(share === "0%" ? `${only} we need ${min}. He's the backup.` : `${only} ${min} play. He plays below his ratings.`);
  });

  it("a man who plays hurt and hardly plays is the backup, with no snaps line; one who does play keeps both", () => {
    const men = ["a", "b", "c", "d"].map((id) => ({ id, name: `Al ${id}`, position: "S" })) as unknown as PlayerView[];
    const facts = (share: number, own = true): RosterFacts => ({ depth: true, snaps: { a: share, b: 1, c: 0.9, d: 0 }, hurt: [{ playerId: "a", position: "S", gamesLeft: 1, outForSeason: false, playsHurt: true }, { playerId: "d", position: "S", gamesLeft: 2, outForSeason: false, playsHurt: false }], ...(own ? { order: { byUser: [], closed: null } } : {}) });
    expect(L.orderNote(facts(0.02), men, men[0], 3)).toBe("Only 2 healthy safeties, and we need 3. He's the backup.");
    expect(L.orderNote(facts(0.02, false), men, men[0], 3)).toBe("Only 2 healthy safeties, and they need 3. He's the backup.");
    expect(L.snapsLine(facts(0.02), "a")).toBeNull();
    expect(L.orderNote(facts(0.3), men, men[0], 3)).toBe("Only 2 healthy safeties, and 3 play. He plays below his ratings.");
    expect(L.snapsLine(facts(0.3), "a")).toBe("Plays about 30% of snaps");
    // A healthy man deep in the order still says his 0%.
    expect(L.snapsLine({ ...facts(0.3), hurt: [] }, "d")).toBe("Plays about 0% of snaps");
  });

  it("the hub's note in the design's forms", () => {
    const h = (out: number, playing: number, startersOut = 0): TeamHealth => ({ startersOut, guySafe: false, game: null, roster: { depth: true, hurt: [...Array.from({ length: out }, (_, i) => ({ playerId: `o${i}`, playsHurt: false })), ...Array.from({ length: playing }, (_, i) => ({ playerId: `p${i}`, playsHurt: true }))] as never } });
    expect(L.rosterNote(h(3, 0, 1))).toBe("3 out, 1 starter");
    expect(L.rosterNote(h(2, 1))).toBe("1 plays hurt, 2 out");
    expect(L.rosterNote(h(2, 0))).toBe("2 out");
    expect(L.rosterNote(h(0, 0))).toBeNull();
    expect(L.rosterNote(undefined)).toBeNull();
  });

  it("week results: who the game cost, longest first, two by name, and who is back", async () => {
    const [q1] = at(later, "QB") as [PlayerView];
    // Out one game, in week 2: back after week 3's.
    const w = worker(hurt([q1.id, 1]));
    const view = w.want({ op: "simWeek", includeUser: true }, "sim").view;
    const mine = view.results.find((x) => x.week === 3 && (x.home === ME || x.away === ME));
    expect(mine).toBeDefined();
    const game = view.health?.game;
    expect(game?.gameId).toBe(mine?.gameId);
    expect(game?.back.map((x) => x.playerId)).toEqual([q1.id]);
    // The men this game cost a later one, from the save's own list.
    const cost = (w.fs.current?.injuries ?? []).filter((i) => i.gameId === mine?.gameId && (w.fs.current as FranchiseState).rosters[ME]?.includes(i.playerId));
    expect(game?.hurt.map((x) => x.playerId).sort()).toEqual(cost.map((x) => x.playerId).sort());
    expect(L.gameHurtLines(game).at(-1)).toBe(`Back: ${short(q1.name)}, QB.`);
    const man = (name: string, position: Position, gamesLeft: number, o = {}): never => ({ playerId: name, name, position, gamesLeft, outForSeason: false, playsHurt: false, ...o }) as never;
    expect(L.gameHurtLines({ gameId: "g", hurt: [man("Al Cole", "RB", 3), man("Jo Dane", "CB", 1), man("X Y", "S", 1), man("Z W", "S", 1)], back: [] })).toEqual(["Hurt: A. Cole, RB, out 3 games. J. Dane, CB, out 1 game. 2 more on your roster."]);
    expect(L.gameHurtLines({ gameId: "g", hurt: [man("Al Cole", "RB", 21, { outForSeason: true })], back: [{ playerId: "t", name: "Ty Ruiz", position: "S" }] })).toEqual(["Hurt: A. Cole, RB, out for the season.", "Back: T. Ruiz, S."]);

    const r = await new Rig().load(hurt([q1.id, 1]));
    await r.key("2");
    expect(r.top.id).toBe("weekResults");
    expect(r.frame().textContent).toContain(`Back: ${short(q1.name)}, QB.`);
  });
});

describe("The stylesheet's part (art check, 2026-12-26)", () => {
  const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** What the rules with this selector declare, later ones over earlier. */
  const decls = (selector: string): Record<string, string> => Object.fromEntries([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(",").some((x) => x.trim() === selector)).flatMap((m) => (m[2] as string).split(";").filter((d) => d.includes(":")).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])));
  it("the card's status sticks to the bottom, the injury line is chalk in the breadcrumb's place, and the keys follow the list where they would cover it", () => {
    expect(decls(".menu-frame.card-frame > .sheet > .status")).toMatchObject({ position: "sticky", bottom: "0", "z-index": "1", background: "var(--surface)", color: "var(--chalk)", padding: "8px 0" });
    expect(decls(".crumb-cell > .crumb-status.hurt")["color"]).toBe("var(--chalk)");
    expect(decls("html.layout-short .menu-frame.franchise-roster-frame.lineups .key-legend")["position"]).toBe("static");
    for (const scale of ["1.5", "2"]) for (const frame of ["lineups", "week-health"]) expect(decls(`html.layout-stacked[style*="--text-scale: ${scale}"] .menu-frame.${frame} .key-legend`)["position"]).toBe("static");
  });
  it("the frames carry the classes those rules read, in a franchise with M5 only", async () => {
    const r = await new Rig().load(season);
    await r.key("Escape");
    expect(r.frame().querySelector(".status.slim")).not.toBeNull();
    await r.key("Escape");
    await r.key("3");
    await r.key("Enter");
    expect(r.frame().classes).toContain("card-frame");
    await r.key("Escape");
    await r.key("Escape");
    await r.key("2");
    expect(r.frame().classes).toContain("week-health");
  });
});

describe("Your guy", () => {
  const guyId = (s: FranchiseState): string => at(s, "WR").find((p) => Math.max(p.skills["hands"] ?? 0, p.ratings.speed, p.skills["routeRunning"] ?? 0) < 90)?.id as string;

  it("healthy: his snaps and that he can't get hurt, once, under the countdown", async () => {
    const id = guyId(later);
    const w = worker(structuredClone(later));
    w.want({ op: "setProject", playerId: id }, "training");
    const r = await new Rig().load(w.fs.current as FranchiseState);
    await r.key("6");
    const text = r.frame().textContent;
    expect(text).toMatch(/Plays about \d+% of snaps/);
    expect(text.split("He can't get hurt while he's your guy.")).toHaveLength(2);
  });

  it("already hurt when picked: the hub, his screen and the drills say so, and Change your guy stays on", async () => {
    const id = guyId(later);
    const w = worker(hurt([id, 2]));
    const v = w.want({ op: "setProject", playerId: id }, "training").view;
    const r = await new Rig().load(w.fs.current as FranchiseState);
    expect(`${r.row("6").label}. ${r.row("6").note}`).toMatch(/^Your guy: .+\. Out 2 games\. No training\.$/);
    await r.key("6");
    const text = r.frame().textContent;
    expect(text).toContain("Out 2 games");
    const n = v.project?.star.trainingsToGo as number;
    expect(text).toContain(v.project?.star.reachable === true ? `Still ${n} ${n === 1 ? "training" : "trainings"} to go. He trains again when he's back.` : "Can't reach 90 this season.");
    expect(text).not.toContain("He can't get hurt");
    const rows = r.rows();
    for (const x of rows.filter((y) => y.action.startsWith("guyDrill:"))) expect(x).toMatchObject({ on: false, reason: "he's hurt" });
    expect(rows.find((x) => x.label === "Change your guy")?.on).toBe(true);
  });

  it("Full roster says a backup's snaps in place of \"Backup. May not play.\"", async () => {
    const r = await new Rig().load(season);
    await r.key("6");
    await r.key(r.rows().find((x) => x.label === "Full roster")?.key as string);
    await r.to(at(season, "WR")[4]?.id as string);
    const text = r.frame().textContent;
    expect(text).toMatch(/Plays about \d+% of snaps\./);
    expect(text).not.toContain("May not play");
  });
});

describe("His name on a flagged kick", () => {
  it("a tackle on a punt return counts with a flag on the return, as in the box score, and not when the punt is run again", () => {
    const punt = (after: object, penalty = "returnTeamIllegalBlock"): PlayEvent => ({ t: "play", before: { possession: "home", down: 4, phase: "scrimmage" }, after, offense: { call: "punt" }, play: { kind: "punt", fouls: [{ penalty }], detail: { participants: { tackler: "g" } } }, penalty: { kind: "accept", foul: 0 } }) as unknown as PlayEvent;
    const rules = { returnTeamIllegalBlock: { enforcement: "spotOfFoul" }, offside: { enforcement: "previousSpot" } };
    const him = { playerId: "g", name: "Dre Okafor" };
    expect(creditText(punt({ possession: "away", down: 1, phase: "scrimmage" }), him, rules)).toBe("Okafor tackle.");
    expect(creditText(punt({ possession: "home", down: 4, phase: "scrimmage" }, "offside"), him, rules)).toBeNull();
  });

  it("a punt or field goal waiting on a decision names him, and stops when the penalty brings it back", () => {
    const him = { playerId: "g", name: "Dre Okafor" };
    const rules = { offside: { enforcement: "previousSpot" } };
    const before = { possession: "home", down: 4, phase: "scrimmage" };
    for (const [kind, role, words] of [["punt", "tackler", "Okafor tackle."], ["fieldGoal", "kicker", "Okafor kick."]] as const) {
      const ev = (after: object, penalty: object | null): PlayEvent => ({ t: "play", before, after, offense: { call: kind }, play: { kind, fouls: [{ penalty: "offside" }], detail: { participants: { [role]: "g" } } }, penalty }) as unknown as PlayEvent;
      // Pending: nothing is enforced yet, so its after is its before (pendingEvent).
      expect(creditText(ev(before, null), him, rules), kind).toBe(words);
      expect(creditText(ev({ ...before }, { kind: "accept", foul: 0 }), him, rules), kind).toBeNull();
    }
  });

  it("a fair catch gives him no return, on a punt or a kickoff; a return still does", () => {
    const him = { playerId: "g", name: "Vic Larkspur" };
    const kick = (kind: "punt" | "kickoff", cls: string, role = "returner"): PlayEvent => ({ t: "play", before: { possession: "home", down: 4, phase: "scrimmage" }, after: { possession: "away", down: 1, phase: "scrimmage" }, offense: { call: kind }, play: { kind, detail: { class: cls, participants: { [role]: "g" } } }, penalty: null }) as unknown as PlayEvent;
    for (const c of ["fairCatchShort", "fairCatchLong"]) expect(creditText(kick("punt", c), him, {}), c).toBeNull();
    expect(creditText(kick("kickoff", "fairCatch"), him, {})).toBeNull();
    expect(creditText(kick("punt", "returnedShort"), him, {})).toBe("Larkspur return.");
    expect(creditText(kick("kickoff", "returned"), him, {})).toBe("Larkspur return.");
    expect(creditText(kick("punt", "fairCatchLong", "punter"), him, {})).toBe("Larkspur punt.");
  });
});

describe("The injury line", () => {
  const n = (kind: "hurt" | "back", side: "home" | "away", position: Position, left: number | null, cameIn: number | null, play = 5): InjuryNotice => ({ kind, side, position, play, left: left === null ? null : { playerId: `${side}${left}`, number: left }, cameIn: cameIn === null ? null : { playerId: `${side}${cameIn}`, number: cameIn } });

  it("the design's sentences, by side, and in full for screen readers", () => {
    expect(L.injuryLines([n("hurt", "home", "RB", 22, 31)], "home", null)).toEqual(["RB 22 is hurt. RB 31 is in."]);
    expect(L.injuryLines([n("hurt", "home", "RB", 22, 31)], "home", null, true)).toEqual(["Running back 22 is hurt. Running back 31 is in."]);
    expect(L.injuryLines([n("hurt", "away", "CB", 24, 30)], "home", null)).toEqual(["Their CB 24 is hurt. CB 30 is in."]);
    expect(L.injuryLines([n("back", "home", "RB", null, 22)], "home", null)).toEqual(["RB 22 is back in."]);
    expect(L.injuryLines([n("back", "away", "RB", null, 22)], "home", null)).toEqual([]);
    expect(L.injuryLines([n("hurt", "home", "RB", 22, 31), n("hurt", "home", "OL", 71, 60)], "home", null)).toEqual(["RB 22 and OL 71 are hurt. Details has the rest."]);
    expect(L.injuryLines([n("hurt", "away", "RB", 22, 31), n("hurt", "home", "OL", 71, null)], "home", null)).toEqual(["OL 71 is hurt.", "Their RB 22 is hurt. RB 31 is in."]);
    expect(L.injuryLines([n("hurt", "home", "WR", 11, 84)], "home", { playerId: "home11", surname: "Okafor" })).toEqual(["Okafor is hurt. WR 84 is in."]);
    // Hurt and back again before any screen stopped: nothing to say.
    expect(L.injuryLines([n("hurt", "home", "RB", 22, 31), n("back", "home", "RB", null, 22, 9)], "home", null)).toEqual([]);
  });

  it("RD5, RD6: in a played game every notice shows on the next screen that waits, leaves at the snap and names nobody", async () => {
    type Game = { request: DecisionRequest | null; hurt?: InjuryNotice[]; events: { t: string }[]; human: "home" | "away"; matchup: Record<"home" | "away", { pool: { players: { name: string }[] } }> };
    const saves = [season, later];
    for (let shown = 0; shown === 0; ) {
      // About three notices a game, so a second game is needed about one time in twenty.
      const save = saves.shift();
      if (save === undefined) throw new Error("no game had an injury");
      const r = await new Rig().load(save);
      await r.key("1");
      await r.key("1");
      const game = (): Game => r.hh.app["game"] as unknown as Game;
      const names = new Set([...game().matchup.home.pool.players, ...game().matchup.away.pool.players].map((p) => p.name.split(" ").slice(1).join(" ")));
      const plays = (events: readonly { t: string }[]): number => events.filter((e) => e.t === "play").length;
      /** Plays run when the last screen waited for him, and the play a decision screen showed before it was in the log. */
      let before = 0;
      let asked: string | null = null;
      while (game().request !== null) {
        const g = game();
        const lines = L.injuryLines(g.hurt ?? [], g.human, null);
        const el = r.hh.call<FakeEl>("lastPlayBlock", g);
        expect((el.querySelectorAll(".injury-line") as unknown as FakeEl[]).map((x) => x.textContent)).toEqual(lines);
        shown += lines.length;
        for (const l of lines) for (const w of l.match(/[A-Z][a-z]+/g) ?? []) if (!["Their", "Details"].includes(w)) expect(names.has(w), l).toBe(false);
        const now = plays(g.events);
        const pending = pendingPlay(g.request);
        const key = pending === null ? null : pendingKey(pending.play);
        // A screen with a new play, in the log or waiting on this decision, shows only what happened since the screen before it.
        if (now > before || (key !== null && key !== asked)) for (const x of g.hurt ?? []) expect(plays(g.events.slice(0, x.play + 1))).toBeGreaterThan(before);
        before = now;
        asked = key;
        r.hh.call("sendAnswer", g, scriptedAnswer(g.request as DecisionRequest));
        await r.settle();
      }
      if (shown > 0) expect(r.spoken.some((x) => /(back|receiver|end|lineman|linebacker|safety) \d+ is (hurt|back in)\./i.test(x))).toBe(true);
    }
  });

  it("a snap that stops on a decision clears the last play's line, live and after a reload, and keeps one he hasn't seen", async () => {
    type Game = { request: DecisionRequest | null; hurt?: InjuryNotice[]; hurtShown?: boolean; events: { t: string }[] };
    const r = await new Rig().load(season);
    await r.key("1");
    await r.key("1");
    const game = (x = r): Game => x.hh.app["game"] as unknown as Game;
    const last = (): number => game().events.map((e) => e.t).lastIndexOf("play");
    const put = (): InjuryNotice => n("hurt", "home", "RB", 22, 31, last());
    /** On each waiting screen, a line of its last play that he reads; then his answer. */
    let marked: InjuryNotice | null = null;
    let asked: string | null = null;
    let seen = 0;
    while (game().request !== null && seen < 2) {
      const g = game();
      const pending = pendingPlay(g.request);
      const key = pending === null ? null : pendingKey(pending.play);
      if (key !== null && key !== asked && marked !== null) {
        seen++;
        expect(g.hurt).not.toContain(marked);
        expect(r.hh.call<FakeEl>("lastPlayBlock", g).textContent).not.toContain("22");
        // The reload brings every notice of the game; the marked one stands in for the last play's own.
        const again = new Rig();
        const real = (again.hh.app as unknown as { onStep(m: object): Promise<void> }).onStep.bind(again.hh.app);
        const mark = marked;
        Object.assign(again.hh.app, { onStep: (m: { injuries?: InjuryNotice[] }) => real({ ...m, injuries: [...(m.injuries ?? []), mark] }) });
        await again.load(r.state);
        await again.key("1");
        if (again.hh.app["game"] == null) await again.key("1");
        expect(pendingPlay(game(again).request)).not.toBeNull();
        expect(game(again).hurt?.some((x) => x.left?.playerId === "home22")).toBe(false);
        // Taken over from Auto: one from a play whose screen was skipped is still new to him when the ruled play shows.
        const unseen = put();
        Object.assign(g, { hurt: [unseen], hurtShown: false, shownPending: null });
        r.hh.call("handOver", g);
        await r.settle();
        expect(g).toMatchObject({ hurt: [unseen], hurtShown: true, shownPending: key });
      }
      asked = key;
      marked = key === null && last() >= 0 ? put() : null;
      if (marked !== null) (g.hurt ??= []).push(marked);
      r.hh.call("sendAnswer", g, scriptedAnswer(g.request as DecisionRequest));
      await r.settle();
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("a reload shows what the last screen did", () => {
    const play = (possession: "home" | "away", kind = "run", call = "run"): GameEvent => ({ t: "play", before: { possession }, play: { kind }, offense: { call } }) as unknown as GameEvent;
    const events = [play("home"), play("away", "punt", "punt"), play("home"), play("away")];
    const notices = [0, 1, 2, 3].map((i) => n("hurt", "home", "RB", 20 + i, 31, i));
    const since = (o: { autoAdvance: boolean; autoDefense: boolean }, upTo = 4): number[] => L.unseenNotices(notices.slice(0, upTo), events.slice(0, upTo), { human: "home", ...o }).map((x) => x.play);
    expect(since({ autoAdvance: true, autoDefense: false })).toEqual([3]);
    expect(since({ autoAdvance: true, autoDefense: true })).toEqual([2, 3]);
    // Their punt was continued for him: the play before it was never on a screen that waited.
    expect(since({ autoAdvance: true, autoDefense: false }, 2)).toEqual([0, 1]);
    expect(since({ autoAdvance: false, autoDefense: false }, 2)).toEqual([1]);
  });
});
