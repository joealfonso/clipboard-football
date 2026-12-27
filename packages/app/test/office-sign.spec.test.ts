// Spec tests for M6 A slice 2, Sign (docs/specs/m6a-screens-build.md, sections 4.3 to 4.6 and 5,
// SA2, SA6 to SA11 on the signing screens). Expected words come from the spec, expected places and
// numbers from the worker's own replies. The App runs on the fake DOM over a real franchise worker,
// with one drafted franchise (roster moves on).

import type { FranchiseState, FreeAgent, PlayerView, Position, TeamSummary } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { ClickPicker } from "../src/ui/click";
import { FocusTrail } from "../src/ui/overlay";
import { FakeEl, installFakeDom } from "./fake-dom";
import { ME, Rig, prepare, short, withHurt, worker } from "./m5-roster-spec-support";

const disk = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/ui/storage", async (orig) => ({
  ...(await orig<typeof import("../src/ui/storage")>()),
  writeFranchiseSave: () => (disk.fail ? Promise.reject(new Error("QuotaExceededError")) : Promise.resolve()),
}));

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const prep = prepare();
let ON: FranchiseState;
/** ON with a WR cut: 52 players, a spot open. */
let OPEN: FranchiseState;
let CUT_ID: string;
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  const w = worker(prep);
  w.want({ op: "create", seed: 31, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office: { moves: true } }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  ON = structuredClone(w.state);
  CUT_ID = summaryOf(ON).positions.WR.players.at(-1)?.id as string;
  OPEN = move(ON, null, CUT_ID);
});

// ---------------------------------------------------------------- the worker

const summaryOf = (s: FranchiseState, team = ME): TeamSummary => worker(prep, s).want({ op: "teamSummary", teamId: team }, "teamSummary").summary;
const pool = (s: FranchiseState): readonly FreeAgent[] => worker(prep, s).want({ op: "freeAgents" }, "freeAgents").players;
const mineOf = (s: FranchiseState): readonly string[] => s.rosters[ME] as readonly string[];
function move(s: FranchiseState, sign: string | null, cut: string | null): FranchiseState {
  const w = worker(prep, s);
  expect(w.want({ op: "makeMove", move: { sign, cut } }, "moveMade").answer).toEqual({ code: "accepted" });
  return structuredClone(w.state);
}
const after = (s: FranchiseState, req: FranchiseRequest): FranchiseState => {
  const w = worker(prep, s);
  w.fs.handle(req);
  return structuredClone(w.state);
};
const freeAt = (s: FranchiseState, pos: Position): FreeAgent => pool(s).find((p) => p.position === pos && !p.cutThisSeason && p.gamesLeft === undefined) as FreeAgent;
/** `gone` leaves T05's roster for `into` (a free man), as a cut and a signing there; hurt when `games` > 0. */
function swapOnT05(s: FranchiseState, gone: string, into: string, games: number): FranchiseState {
  const numbers: Record<string, number> = { ...s.numbers, [into]: s.numbers[gone] as number };
  delete numbers[gone];
  const g = s.season.results.find((x) => x.home === "T05" || x.away === "T05");
  const week = (g?.week ?? 0) + 1;
  return {
    ...s,
    numbers,
    rosters: { ...s.rosters, T05: (s.rosters["T05"] ?? []).map((x) => (x === gone ? into : x)) },
    injuries: [...(s.injuries ?? []).filter((i) => i.playerId !== gone), ...(games > 0 && g !== undefined ? [{ playerId: gone, gameId: g.gameId, week: g.week, gamesOut: games }] : [])],
    moves: [...(s.moves ?? []), { season: 0, week, teamId: "T05", playerId: gone, kind: "cut" as const }, { season: 0, week, teamId: "T05", playerId: into, kind: "sign" as const }],
  };
}
const everyone = (t: TeamSummary): PlayerView[] => Object.values(t.positions).flatMap((p) => p.players);
const nth = (n: number): string => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const PLURAL: Record<Position, [string, string]> = { QB: ["quarterback", "quarterbacks"], RB: ["running back", "running backs"], WR: ["wide receiver", "wide receivers"], TE: ["tight end", "tight ends"], OL: ["offensive lineman", "offensive linemen"], DL: ["defensive lineman", "defensive linemen"], LB: ["linebacker", "linebackers"], CB: ["cornerback", "cornerbacks"], S: ["safety", "safeties"], K: ["kicker", "kickers"], P: ["punter", "punters"] };
const men = (n: number, p: Position): string => `${n} ${PLURAL[p][n === 1 ? 0 : 1]}`;

// ---------------------------------------------------------------- the App

class Office extends Rig {
  readonly asked: FranchiseRequest[] = [];
  hold: FranchiseRequest["op"] | null = null;
  late: { m: ToWorker }[] = [];
  private forward!: (m: ToWorker) => void;
  constructor() {
    super(prep);
    const app = this.hh.app as unknown as { client: { send: (m: ToWorker) => void }; screenTrail: unknown };
    this.forward = app.client.send;
    app.client = {
      send: (m) => {
        if (m.t === "franchise") this.asked.push(structuredClone(m.req));
        if (m.t === "franchise" && m.req.op === this.hold) this.late.push({ m });
        else this.forward(m);
      },
    };
    app.screenTrail = new FocusTrail();
  }
  async release(order: "sent" | "reversed" = "sent"): Promise<void> {
    this.hold = null;
    const late = this.late.splice(0);
    for (const x of order === "reversed" ? late.reverse() : late) {
      this.forward(x.m);
      this.pump();
    }
    await this.settle();
  }
  model(): { title: string; body?: readonly string[] } {
    return this.hh.call("screenModel");
  }
  async repeat(k: string): Promise<void> {
    this.hh.call("onKey", { key: k, repeat: true, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  note(k: string): string {
    return (this.row(k) as { note?: string }).note ?? "";
  }
  table(): FakeEl[] {
    return (this.frame().querySelectorAll("tr") as unknown as FakeEl[]).slice(1);
  }
  ids(): string[] {
    return this.table().map((tr) => (tr.attrs.get("id") as string).replace(/^(fa|who)-/, ""));
  }
  /** The table's highlighted man. */
  at(): string {
    return (this.frame().querySelectorAll("table")[0]?.attrs.get("aria-activedescendant") as string).replace(/^(fa|who)-/, "");
  }
  async go(id: string): Promise<void> {
    const i = this.ids().indexOf(id);
    expect(i, `${id} on ${this.top.id}`).toBeGreaterThanOrEqual(0);
    await this.key("Home");
    for (let n = 0; n < i; n++) await this.key("ArrowDown");
    expect(this.at()).toBe(id);
  }
  async free(tab?: Position): Promise<void> {
    await this.hub();
    await this.key("5");
    await this.key("2");
    for (let i = 0; i < 12 && tab !== undefined && this.note("1") !== tab; i++) await this.key("ArrowRight");
  }
  async card(p: { id: string; position: Position }): Promise<void> {
    await this.free(p.position);
    await this.go(p.id);
    await this.key("Enter");
    expect(this.top.id).toBe("faCard");
  }
  /** From Who goes, pick this man: the sheet. */
  async pickCut(id: string): Promise<void> {
    await this.go(id);
    await this.key("Enter");
    expect(this.top.id).toBe("moveSheet");
  }
  made(): FranchiseRequest[] {
    return this.asked.filter((q) => q.op === "makeMove");
  }
}
async function open(s: FranchiseState): Promise<Office> {
  const r = new Office();
  await r.load(s);
  return r;
}
const storedRoster = (r: Office): readonly string[] => mineOf((r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save);
const keys = (r: Office): string[] => r.rows().map((x) => x.key);

/** ON with this position at its max, still 53: cut WRs or LBs, sign at it. */
function full(pos: Position): FranchiseState {
  let s = ON;
  while (summaryOf(s).positions[pos].count < summaryOf(s).positions[pos].max) {
    const give = pos === "WR" ? "LB" : "WR";
    s = move(s, freeAt(s, pos).id, summaryOf(s).positions[give].players.at(-1)?.id as string);
  }
  return s;
}

// ---------------------------------------------------------------- free agents

describe("4.3 Free agents", () => {
  /** The On your team column by the spec's words, from the worker's replies. */
  function column(s: FranchiseState, p: FreeAgent): { text: string; place: number; bottom: boolean } {
    const w = worker(prep, s);
    const t = w.want({ op: "teamSummary", teamId: ME }, "teamSummary");
    const ps = t.summary.positions[p.position].players;
    const hurt = new Set((s.injuries ?? []).map((i) => i.playerId));
    const byUser = t.roster?.order?.byUser.includes(p.position) === true;
    const lower = ps.findIndex((x) => x.overall < p.overall);
    const ahead = ps.slice(0, byUser ? (lower < 0 ? ps.length : lower) : p.depthRank - 1);
    const place = ahead.filter((x) => !hurt.has(x.id)).length + 1;
    const text = p.cutThisSeason ? "You cut him" : p.gamesLeft !== undefined ? (p.outForSeason === true ? "Out for the season" : `Out ${p.gamesLeft} game${p.gamesLeft === 1 ? "" : "s"}`) : `${nth(place)} of ${ps.filter((x) => !hurt.has(x.id)).length + 1}`;
    return { text, place, bottom: p.cutThisSeason || p.gamesLeft !== undefined };
  }

  it("places and both sort orders, with a hurt man of his own, his own order, and a man he cut last", async () => {
    // His order has a weak back on top, so a better free back's place is not his place by overall.
    const free = pool(OPEN).filter((p) => p.position === "RB").sort((a, b) => a.overall - b.overall);
    const worst = (free[0] as FreeAgent).id;
    expect((free.at(-1) as FreeAgent).overall).toBeGreaterThan((free[0] as FreeAgent).overall);
    let s = after(move(OPEN, worst, null), { op: "simWeek", includeUser: true });
    while (summaryOf(s).positions.RB.players[0]?.id !== worst) s = after(s, { op: "moveUpDepth", position: "RB", playerId: worst });
    s = withHurt(s, [summaryOf(s).positions.RB.players[0]?.id as string, 3]);
    const r = await open(s);
    await r.free("RB");
    const board = pool(s).filter((p) => p.position === "RB");
    const cols = new Map(board.map((p) => [p.id, column(s, p)]));
    const bottom = (id: string): number => (cols.get(id)?.bottom ? 1 : 0);
    const overall = board.map((p) => p.id).sort((a, b) => bottom(a) - bottom(b));
    expect(r.ids()).toEqual(overall);
    for (const [i, tr] of r.table().entries()) expect(tr.children.at(-1)?.textContent, overall[i]).toBe(cols.get(overall[i] as string)?.text);
    await r.key("s");
    expect(r.note("S")).toBe("Place on your team");
    expect(r.ids()).toEqual([...overall].sort((a, b) => bottom(a) - bottom(b) || (bottom(a) === 1 ? 0 : (cols.get(a)?.place as number) - (cols.get(b)?.place as number))));
    await r.repeat("s");
    expect(r.note("S"), "held S").toBe("Place on your team");
    // Both controls start at their first value each time.
    await r.key("Escape");
    await r.key("2");
    expect([r.note("1"), r.note("S")]).toEqual(["All", "Overall"]);
    expect(keys(r)).toEqual(["1", "S", "Enter", "Esc"]);
    // A man he cut this season: said so, last on his tab, and his row still opens.
    await r.free("WR");
    expect(r.ids().at(-1)).toBe(CUT_ID);
    expect(r.table().at(-1)?.textContent).toContain("You cut him");
    await r.go(CUT_ID);
    await r.key("Enter");
    expect(r.row("S")).toMatchObject({ on: false, reason: "you cut him this season" });
    await r.key("s");
    expect([r.top.id, r.status]).toEqual(["faCard", "Sign him: you cut him this season."]);
    expect(r.made()).toEqual([]);
  });

  it("waiting, error and empty: the words, and no action works", async () => {
    const r = await open(OPEN);
    await r.hub();
    await r.key("5");
    r.hold = "freeAgents";
    const sent: { id: number }[] = [];
    const app = r.hh.app as unknown as { client: { send: (m: ToWorker) => void } };
    const real = app.client.send;
    app.client.send = (m) => {
      if (m.t === "franchise" && m.req.op === "freeAgents") sent.push({ id: m.id as number });
      real(m);
    };
    await r.key("2");
    const off = (): boolean[] => r.rows().filter((x) => x.key === "S" || x.key === "Enter").map((x) => x.on);
    expect(off()).not.toContain(true);
    await r.key("Enter");
    expect(r.top.id).toBe("freeAgents");
    r.hh.call("onWorker", { t: "franchise", id: sent[0]?.id, res: { op: "error", error: { code: "internal", message: "x" } } });
    await r.settle();
    expect(r.text()).toContain("Couldn't load free agents. Go back and try again.");
    expect(off()).not.toContain(true);
    r.hold = null;
    r.late = [];
    // No kicker free, then only kickers and punters free.
    for (const [drop, tab, words] of [[["K"], "K", "No free kickers."], [["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S"], "All", "Only kickers and punters are free. They're on the K and P tabs."]] as const) {
      await r.hub();
      await r.key("5");
      r.hold = "freeAgents";
      await r.key("2");
      const id = sent.at(-1)?.id;
      const players = pool(OPEN).filter((p) => !(drop as readonly string[]).includes(p.position));
      r.hh.call("onWorker", { t: "franchise", id, res: { op: "freeAgents", players } });
      await r.settle();
      r.hold = null;
      r.late = [];
      for (let i = 0; i < 12 && r.note("1") !== tab; i++) await r.key("ArrowRight");
      expect(r.text()).toContain(words);
      await r.key("Enter");
      expect(r.top.id).toBe("freeAgents");
    }
  });
});

// ---------------------------------------------------------------- the card and a signing into a spot

describe("4.4 The card", () => {
  it("line 1 and line 2 match the roster after signing, then the status and the next man", async () => {
    const r = await open(OPEN);
    const p = freeAt(OPEN, "WR");
    const before = summaryOf(OPEN);
    const then = summaryOf(move(OPEN, p.id, null));
    const wr = then.positions.WR.players;
    const i = wr.findIndex((x) => x.id === p.id);
    const behind = wr[i + 1];
    await r.card(p);
    expect(keys(r)).toEqual(["Left", "Right", "S", "Esc"]);
    expect(r.row("S").on).toBe(true);
    const text = r.text();
    expect(text).toContain(`He'd be ${nth(i + 1)} of ${wr.length} at WR${behind === undefined ? "." : `, ahead of ${short(behind.name)}.`}`);
    expect(text).toContain(`You'd have ${men(then.positions.WR.count, "WR")}.`);
    for (const [word, u] of [["Offense", "offense"], ["Defense", "defense"]] as const) {
      const [a, b] = [before.averages[u] as number, then.averages[u] as number];
      if (a !== b) expect(text).toContain(`${word} ${a.toFixed(1)} to ${b.toFixed(1)}`);
    }
    await r.key("Escape");
    const list = r.ids();
    await r.key("Enter");
    await r.key("s");
    expect(r.made()).toEqual([{ op: "makeMove", move: { sign: p.id, cut: null } }]);
    expect(r.top.id).toBe("freeAgents");
    expect(r.ids()).not.toContain(p.id);
    expect(r.at()).toBe(list[list.indexOf(p.id) + 1] ?? list.at(-2));
    const status = `${short(p.name)} is signed. He's ${nth(i + 1)} at WR.`;
    expect([r.status, r.spoken.at(-1)]).toEqual([status, status]);
    expect(mineOf(r.state)).toContain(p.id);
  });

  it("Previous and Next fast then S signs only the man shown, and late previews in any order don't stick", async () => {
    const r = await open(OPEN);
    await r.free("LB");
    const list = r.ids();
    await r.key("Enter");
    r.hold = "evaluateMove";
    r.press("ArrowRight");
    r.press("ArrowRight");
    r.press("ArrowRight");
    r.press("ArrowLeft");
    r.press("s");
    await r.settle();
    expect(r.made(), "S while checking").toEqual([]);
    expect(r.row("S")).toMatchObject({ on: false, reason: "checking" });
    await r.release("reversed");
    const shown = pool(OPEN).find((p) => p.id === list[2]) as FreeAgent;
    const then = summaryOf(move(OPEN, shown.id, null));
    const i = then.positions.LB.players.findIndex((x) => x.id === shown.id);
    expect(r.text()).toContain(shown.name.split(" ")[1]);
    expect(r.text()).toContain(`He'd be ${nth(i + 1)} of ${then.positions.LB.count} at LB`);
    const [a, b] = [summaryOf(OPEN).averages.defense as number, then.averages.defense as number];
    if (a !== b) expect(r.text()).toContain(`Defense ${a.toFixed(1)} to ${b.toFixed(1)}`);
    await r.key("s");
    expect(r.made()).toEqual([{ op: "makeMove", move: { sign: shown.id, cut: null } }]);
  });

  it("a hurt man: his line says so, and he can be signed", async () => {
    const week1 = after(OPEN, { op: "simWeek", includeUser: true });
    const gone = summaryOf(week1, "T05").positions.TE.players.at(-1) as PlayerView;
    const s = swapOnT05(week1, gone.id, freeAt(week1, "TE").id, 3);
    const p = { id: gone.id, position: "TE" as Position };
    const name = gone.name;
    const hurt = pool(s).find((x) => x.id === p.id) as FreeAgent;
    expect(hurt.gamesLeft).toBeGreaterThan(0);
    const r = await open(s);
    await r.card(p);
    expect(r.text()).toMatch(new RegExp(`He's out ${hurt.gamesLeft} games?\\. Healthy, he'd be \\d(st|nd|rd|th) of \\d at TE\\.`));
    await r.key("s");
    expect(mineOf(r.state)).toContain(p.id);
    expect(r.status.startsWith(`${short(name)} is signed.`), r.status).toBe(true);
  });
});

// ---------------------------------------------------------------- Who goes and the sheet

describe("4.5, 4.6 Signing at 53", () => {
  it("Who goes lists him all, lowest first; the sheet opens on Back; then the swap, its status and highlight", async () => {
    const p = freeAt(ON, "WR");
    const r = await open(ON);
    await r.card(p);
    expect(r.note("S")).toBe("You'll pick who to cut.");
    await r.key("s");
    expect(r.top.id).toBe("whoGoes");
    expect(r.made()).toEqual([]);
    expect(r.text()).toContain(`53 of 53. Pick 1 to cut for ${short(p.name)}.`);
    expect(keys(r)).toEqual(["Enter", "Esc"]);
    const all = everyone(summaryOf(ON)).sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1));
    expect(r.ids()).toEqual(all.map((x) => x.id));
    const cut = summaryOf(ON).positions.WR.players.at(-1) as PlayerView;
    await r.pickCut(cut.id);
    expect(r.model().title).toBe(`Cut ${short(cut.name)} and sign ${short(p.name)}?`);
    expect(r.rows().map((x) => [x.key, x.label])).toEqual([["1", "Cut and sign"], ["Esc", "Back"]]);
    const then = summaryOf(move(ON, p.id, cut.id));
    const i = then.positions.WR.players.findIndex((x) => x.id === p.id);
    const body = r.model().body as readonly string[];
    expect(body).toContain(`${short(p.name)}, WR ${p.overall}, would be ${nth(i + 1)} at WR.`);
    expect(body).toContain(`You can't sign ${short(cut.name)} back this season.`);
    expect(body.join(" "), "a swap at one position has no count").not.toContain("You'd have");
    // Enter twice, and a held 1 is not said to be ignored, so only Enter and Space here.
    await r.repeat("Enter");
    await r.repeat(" ");
    expect(r.top.id).toBe("moveSheet");
    await r.key("Enter");
    expect(r.top.id, "Enter is Back").toBe("whoGoes");
    expect(r.made()).toEqual([]);
    await r.key("Escape");
    await r.key("Escape");
    const list = r.ids();
    await r.key("Enter");
    await r.key("s");
    await r.pickCut(cut.id);
    await r.key("1");
    expect(r.made()).toEqual([{ op: "makeMove", move: { sign: p.id, cut: cut.id } }]);
    expect(r.top.id).toBe("freeAgents");
    expect(r.at()).toBe(list[list.indexOf(p.id) + 1] ?? list.at(-2));
    expect(r.status).toBe(`${short(cut.name)} is cut. ${short(p.name)} is signed. He's ${nth(i + 1)} at WR.`);
    expect(mineOf(r.state)).toHaveLength(53);
    expect(storedRoster(r)).toEqual(mineOf(r.state));
  });

  /** Every row of Who goes against the worker's own answer for that pair. */
  async function marks(r: Office, s: FranchiseState, p: FreeAgent): Promise<{ can: string[]; cannot: string[] }> {
    const w = worker(prep, s);
    const t = summaryOf(s);
    const got = { can: [] as string[], cannot: [] as string[] };
    for (const tr of r.table()) {
      const id = (tr.attrs.get("id") as string).slice(4);
      const x = everyone(t).find((y) => y.id === id) as PlayerView;
      const a = w.want({ op: "evaluateMove", move: { sign: p.id, cut: id } }, "move").preview.answer;
      const reason = a.code === "positionMin" ? `you need ${men(a.min, a.position)}` : a.code === "positionMax" ? `you'd have ${men(a.count, a.position)}, the most is ${a.max}` : null;
      if (reason === null) expect(a.code).toBe("accepted");
      expect(tr.attrs.get("aria-disabled") === "true", `${x.position} ${id} ${a.code}`).toBe(reason !== null);
      if (reason !== null) expect(tr.attrs.get("aria-label"), id).toContain(reason);
      (reason === null ? got.can : got.cannot).push(id);
    }
    return got;
  }

  it("a full position: only that position can go, others say why on Enter", async () => {
    const s = full("RB");
    const t = summaryOf(s).positions.RB;
    const p = freeAt(s, "RB");
    const r = await open(s);
    await r.card(p);
    expect(r.note("S")).toBe(`You have ${men(t.count, "RB")}, the most allowed. You'll pick which one to cut.`);
    await r.key("s");
    const got = await marks(r, s, p);
    expect(got.can.sort()).toEqual(t.players.map((x) => x.id).sort());
    await r.go(got.cannot[0] as string);
    await r.key("Enter");
    expect(r.top.id).toBe("whoGoes");
    expect(r.status).toContain(`you'd have ${men(t.max + 1, "RB")}, the most is ${t.max}.`);
    await r.pickCut(got.can[0] as string);
    await r.key("1");
    expect(summaryOf(r.state).positions.RB.count).toBe(t.max);
  });

  it("the kicker: with one, signing a second keeps him safe to cut; at the most, only a kicker goes", async () => {
    expect(summaryOf(ON).positions.K.count).toBe(1);
    const p = freeAt(ON, "K");
    const r = await open(ON);
    await r.card(p);
    await r.key("s");
    const old = summaryOf(ON).positions.K.players[0]?.id as string;
    expect((await marks(r, ON, p)).can).toContain(old);
    await r.pickCut(old);
    await r.key("1");
    expect(summaryOf(r.state).positions.K.players.map((x) => x.id)).toEqual([p.id]);
    // Two kickers, the most: a third can only replace one.
    const two = full("K");
    const q = freeAt(two, "K");
    const r2 = await open(two);
    await r2.card(q);
    await r2.key("s");
    expect((await marks(r2, two, q)).can.sort()).toEqual(summaryOf(two).positions.K.players.map((x) => x.id).sort());
  });

  it("his guy in Who goes: tagged, warned, and the hub asks for another", async () => {
    let s = ON;
    const view = worker(prep, s).want({ op: "trainingView" }, "training").view;
    const c = view.candidates.find((x) => x.starter && x.position === "WR" && x.star !== null) as { playerId: string; name: string };
    s = after(s, { op: "setProject", playerId: c.playerId });
    const rating = worker(prep, s).want({ op: "trainingView" }, "training").view.project?.choices.find((x) => x.blocked === null)?.rating as string;
    s = after(s, { op: "trainProject", rating });
    const p = freeAt(s, "WR");
    const r = await open(s);
    await r.card(p);
    await r.key("s");
    expect(r.table().find((tr) => tr.attrs.get("id") === `who-${c.playerId}`)?.textContent).toContain("Your guy");
    await r.pickCut(c.playerId);
    const last = c.name.split(" ").slice(1).join(" ");
    expect(r.model().body).toContain(`${last} is your guy. If you cut him, you'll pick another.`);
    await r.key("1");
    await r.hub();
    expect(r.text()).toContain(`${last} is gone. Pick your guy`);
  });
});

// ---------------------------------------------------------------- refused and unsaved

describe("SA8, SA11: a move closed or refused while the screens are open", () => {
  /** The worker's state changes behind the screen: a game of the open week is played. */
  function halfWeek(r: Office): void {
    const g = r.state.season.schedule.find((x) => x.week === 1 && x.home !== ME && x.away !== ME) as { id: string };
    const s = after(r.state, { op: "simGame", gameId: g.id });
    r.fs.handle({ op: "load", save: s });
  }

  it.each([["card into a spot", "open"], ["the sheet at 53", "full"]] as const)("%s: the refusal is said, nothing changes, one makeMove", async (_what, which) => {
    const s = which === "open" ? OPEN : ON;
    const p = freeAt(s, "WR");
    const r = await open(s);
    await r.card(p);
    if (which === "full") {
      await r.key("s");
      await r.pickCut(summaryOf(s).positions.WR.players.at(-1)?.id as string);
    }
    halfWeek(r);
    const roster = [...mineOf(r.state)];
    await r.key(which === "open" ? "s" : "1");
    expect(r.made()).toHaveLength(1);
    expect(r.status).toBe("Finish this week's games first.");
    expect(mineOf(r.state)).toEqual(roster);
    expect(storedRoster(r)).toEqual(roster);
  });

  it("he's with another team now: the sentence names them", async () => {
    const p = freeAt(OPEN, "S");
    const r = await open(OPEN);
    await r.card(p);
    r.fs.handle({ op: "load", save: swapOnT05(r.state, summaryOf(r.state, "T05").positions.S.players.at(-1)?.id as string, p.id, 0) });
    expect(summaryOf(r.state, "T05").positions.S.players.map((x) => x.id)).toContain(p.id);
    expect(mineOf(r.state)).toHaveLength(52);
    await r.key("s");
    expect(r.status).toMatch(/^He's with the [A-Z][A-Za-z ]+ now\.$/);
    expect(mineOf(r.state)).not.toContain(p.id);
  });

  it("moves already closed: the card is off even at 53, and Who goes never opens", async () => {
    const g = ON.season.schedule.find((x) => x.week === 1 && x.home !== ME && x.away !== ME) as { id: string };
    const s = after(ON, { op: "simGame", gameId: g.id });
    const r = await open(s);
    await r.card(freeAt(s, "WR"));
    expect(r.row("S")).toMatchObject({ on: false, reason: "finish this week's games first" });
    await r.key("s");
    expect([r.top.id, r.status]).toEqual(["faCard", "Sign him: finish this week's games first."]);
    expect(r.made()).toEqual([]);
  });

  it.each([["a signing into a spot", "open"], ["a swap at 53", "full"]] as const)("a failed save on %s: the words, roster, free list and stored save as before, then it works", async (_what, which) => {
    const s = which === "open" ? OPEN : ON;
    const p = freeAt(s, "WR");
    const cut = summaryOf(s).positions.WR.players.at(-1)?.id as string;
    const r = await open(s);
    Object.assign(r.hh.app, { storage: true });
    const sign = async (): Promise<void> => {
      await r.card(p);
      await r.key("s");
      if (which === "full") {
        await r.pickCut(cut);
        await r.key("1");
      }
      await r.settle();
    };
    disk.fail = true;
    try {
      await sign();
    } finally {
      disk.fail = false;
    }
    expect(r.status).toBe(which === "open" ? `Couldn't save. ${short(p.name)} wasn't signed.` : "Couldn't save. Nothing changed.");
    expect(mineOf(r.state)).toEqual(mineOf(s));
    expect(storedRoster(r)).toEqual(mineOf(s));
    expect(r.top.id).toBe("freeAgents");
    expect(r.ids()).toContain(p.id);
    expect(r.ids()).toContain(r.at());
    await r.free();
    expect(r.text()).toContain(`${mineOf(s).length} of 53 on your roster.`);
    await sign();
    expect(mineOf(r.state)).toContain(p.id);
  });
});

describe("a chain of signings and cuts", () => {
  it("roster, stored save, free list and a reload all agree", async () => {
    const r = await open(ON);
    const t = summaryOf(ON);
    const [a, b] = [freeAt(ON, "WR"), freeAt(ON, "CB")];
    const cutA = t.positions.DL.players.at(-1)?.id as string;
    const cutB = t.positions.OL.players.at(-1)?.id as string;
    for (const [p, cut] of [[a, cutA], [b, a.id]] as const) {
      await r.card(p);
      await r.key("s");
      await r.pickCut(cut);
      await r.key("1");
    }
    // A plain cut from the card, then a signing into the spot.
    await r.hub();
    await r.key("3");
    const ids = (): string[] => r.hh.call<{ p: { id: string } }[]>("rosterLines", r.top).map((l) => l.p.id);
    for (let i = 0; i < 3 && !ids().includes(cutB); i++) await r.key("1");
    await r.to(cutB);
    await r.key("Enter");
    await r.key("c");
    await r.key("1");
    const c = freeAt(r.state, "TE");
    await r.card(c);
    await r.key("s");
    const want = [...mineOf(ON).filter((x) => x !== cutA && x !== cutB), b.id, c.id].sort();
    expect([...mineOf(r.state)].sort()).toEqual(want);
    expect([...storedRoster(r)].sort()).toEqual(want);
    const again = await open(r.state);
    await again.free();
    expect(again.text()).toContain("53 of 53 on your roster.");
    for (const id of [cutA, cutB, a.id]) {
      const p = pool(again.state).find((x) => x.id === id) as FreeAgent;
      expect(p.cutThisSeason, id).toBe(true);
      await again.card(p);
      expect(again.row("S")).toMatchObject({ on: false, reason: "you cut him this season" });
    }
  });
});

// ---------------------------------------------------------------- touch

type Find = (f: FakeEl) => FakeEl | undefined;

describe("touch alone, on a phone", () => {
  /** The App as a phone in touch mode, on a clock the test moves (the code reads performance.now). */
  async function onPhone(run: (t: { r: Office; tap: (find: Find, what: string) => Promise<void>; wait: () => void; button: (key: string) => Find; row: (id: string) => Find }) => Promise<void>): Promise<void> {
    installFakeDom(390, 660);
    const g = globalThis as unknown as Record<string, unknown>;
    g["document"] = { ...(g["document"] as object), documentElement: new FakeEl("html") };
    g["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    let now = 10_000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const r = await open(ON);
      Object.assign(r.hh.app, { inputMode: "touch", lastPointer: "touch", clicks: new ClickPicker<unknown>() });
      const tap = async (find: Find, what: string): Promise<void> => {
        const frame = r.frame();
        const el = find(frame);
        expect(el, `${what} on ${r.top.id}`).toBeDefined();
        // As a browser sends a tap: pointer down and up on the screen's root, then the element's own click
        // (rows and keys are picked by the pointer pair, tabs and table lines by their click).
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
      // Longer than the 500 ms a move's row ignores taps after its screen opens.
      await run({ r, tap, button, row, wait: () => void (now += 600) });
    } finally {
      clock.mockRestore();
      installFakeDom(1280, 720);
    }
  }
  const tab = (label: string): Find => (f) => (f.querySelectorAll("button") as unknown as FakeEl[]).find((b) => b.textContent === label);

  it("a signing at 53 by taps, ending on the next man", async () => {
    const p = freeAt(ON, "WR");
    const cut = summaryOf(ON).positions.WR.players.at(-1)?.id as string;
    await onPhone(async ({ r, tap, button, row, wait }) => {
      await tap(button("5"), "Front office");
      await tap(button("2"), "Free agents");
      await tap(tab("WR"), "WR tab");
      const list = r.ids();
      await tap(row(`fa-${p.id}`), "his row");
      expect(r.top.id).toBe("faCard");
      wait();
      await tap(button("S"), "Sign him");
      expect(r.top.id).toBe("whoGoes");
      await tap(row(`who-${cut}`), "the man to cut");
      expect(r.top.id).toBe("moveSheet");
      wait();
      await tap(button("1"), "Cut and sign");
      expect(r.top.id).toBe("freeAgents");
      expect(mineOf(r.state)).toContain(p.id);
      expect(mineOf(r.state)).not.toContain(cut);
      expect(r.at()).toBe(list[list.indexOf(p.id) + 1] ?? list.at(-2));
    });
  });

  it("a tap right after the screen opens cuts and signs nobody; Back works at once, and a later tap works", async () => {
    const p = freeAt(ON, "WR");
    const cut = summaryOf(ON).positions.WR.players.at(-1)?.id as string;
    await onPhone(async ({ r, tap, button, row, wait }) => {
      const nothingDone = (screen: string): void => {
        expect(r.top.id).toBe(screen);
        expect(r.made()).toEqual([]);
        expect(mineOf(r.state)).toEqual(mineOf(ON));
      };
      await tap(button("5"), "Front office");
      await tap(button("2"), "Free agents");
      await tap(tab("WR"), "WR tab");
      await tap(row(`fa-${p.id}`), "his row");
      await tap(button("S"), "Sign him at once");
      nothingDone("faCard");
      wait();
      await tap(button("S"), "Sign him");
      await tap(row(`who-${cut}`), "the man to cut");
      await tap(button("1"), "Cut and sign at once");
      nothingDone("moveSheet");
      await tap(button("Esc"), "Back at once");
      nothingDone("whoGoes");
      await tap(row(`who-${cut}`), "the man again");
      wait();
      await tap(button("1"), "Cut and sign");
      expect(mineOf(r.state)).toContain(p.id);
      expect(mineOf(r.state)).not.toContain(cut);
    });
    // His own card's Cut, then the sheet's Cut him.
    await onPhone(async ({ r, tap, button, wait }) => {
      await tap(button("3"), "Roster");
      const lines = r.hh.call<{ p: { id: string } }[]>("rosterLines", r.top);
      const his = lines[0]?.p.id as string;
      const player = everyone(summaryOf(ON)).find((x) => x.id === his) as PlayerView;
      await tap((f) => (f.querySelectorAll("tr") as unknown as FakeEl[]).find((tr) => tr.textContent.includes(short(player.name))), "his roster row");
      expect(r.top.id).toBe("fCard");
      await tap(button("C"), "Cut at once");
      expect(r.top.id).toBe("fCard");
      wait();
      await tap(button("C"), "Cut");
      expect(r.top.id).toBe("moveSheet");
      await tap(button("1"), "Cut him at once");
      expect([r.top.id, r.made(), mineOf(r.state)]).toEqual(["moveSheet", [], mineOf(ON)]);
      wait();
      await tap(button("1"), "Cut him");
      expect(mineOf(r.state)).not.toContain(his);
    });
  });
});

describe("4.3, 4.4: a position at its most", () => {
  it('the worst newcomer reads "6th of 6" on the list and the card, and one has to go', async () => {
    const s = full("RB");
    const mine = summaryOf(s).positions.RB;
    expect([mine.count, mine.max]).toEqual([6, 6]);
    const worst = pool(s).filter((p) => p.position === "RB" && !p.cutThisSeason && p.gamesLeft === undefined).sort((a, b) => a.overall - b.overall)[0] as FreeAgent;
    expect(worst.overall).toBeLessThan(Math.min(...mine.players.map((x) => x.overall)));
    const r = await open(s);
    await r.free("RB");
    expect(r.table().find((tr) => tr.attrs.get("id") === `fa-${worst.id}`)?.children.at(-1)?.textContent).toBe("6th of 6");
    await r.go(worst.id);
    await r.key("Enter");
    expect(r.text()).toContain("He'd be 6th of 6 at RB.");
    expect(r.note("S")).toBe("You have 6 running backs, the most allowed. You'll pick which one to cut.");
  });
});
