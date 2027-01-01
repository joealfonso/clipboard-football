// Spec tests for M6 A slice 1, Cut (docs/specs/m6a-screens-build.md, section 11 item 1: SA1 to SA5,
// SA10, SA11 for moves, SA15, SA16). Expected words come from the spec, expected numbers from the
// worker's own summaries before and after; office.ts's text helpers are not used to build them. The App
// runs on the fake DOM over a real franchise worker, with one drafted franchise (roster moves on).

import type { FranchiseState, MoveAnswer, Position, TeamSummary } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import type { SeasonView } from "../src/engine/protocol";
import { moveOff, movesClosed } from "../src/ui/office";
import { FocusTrail } from "../src/ui/overlay";
import { installFakeDom } from "./fake-dom";
import { ME, Rig, prepare, short, withHurt, worker } from "./m5-roster-spec-support";

const disk = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/ui/storage", async (orig) => ({
  ...(await orig<typeof import("../src/ui/storage")>()),
  writeFranchiseSave: () => (disk.fail ? Promise.reject(new Error("QuotaExceededError")) : Promise.resolve()),
}));

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const prep = prepare();

/** A drafted franchise; `moves` turns the switch on. */
function make(moves: boolean): FranchiseState {
  const w = worker(prep);
  w.want({ op: "create", seed: 31, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, ...(moves ? { office: { moves: true } } : {}) }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  return structuredClone(w.state);
}
let ON: FranchiseState;
let OFF: FranchiseState;
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  ON = make(true);
  OFF = make(false);
});

// ---------------------------------------------------------------- the App

class Office extends Rig {
  readonly asked: FranchiseRequest[] = [];
  holdBack: FranchiseRequest["op"] | null = null;
  private late: ToWorker[] = [];
  private forward!: (m: ToWorker) => void;
  /** Every hub drawn: its row 5. */
  readonly fives: string[] = [];
  constructor() {
    super(prep);
    const app = this.hh.app as unknown as { client: { send: (m: ToWorker) => void }; screenTrail: unknown; render: () => void };
    this.forward = app.client.send;
    app.client = {
      send: (m) => {
        if (m.t === "franchise") this.asked.push(structuredClone(m.req));
        if (m.t === "franchise" && m.req.op === this.holdBack) this.late.push(m);
        else this.forward(m);
      },
    };
    app.screenTrail = new FocusTrail();
    app.render = () => {
      if (this.top.id === "hub") this.fives.push(this.rows().find((r) => r.key === "5")?.label ?? "");
    };
  }
  async release(): Promise<void> {
    this.holdBack = null;
    for (const m of this.late.splice(0)) this.forward(m);
    await this.settle();
  }
  get highlight(): number {
    return this.hh.app["highlight"] as unknown as number;
  }
  model(): { title: string; body?: readonly string[] } {
    return this.hh.call("screenModel");
  }
  async repeat(k: string): Promise<void> {
    this.hh.call("onKey", { key: k, repeat: true, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  rosterIds(): string[] {
    return this.hh.call<{ p: { id: string } }[]>("rosterLines", this.stack.find((o) => o.id === "fRoster")).map((l) => l.p.id);
  }
  /** From the hub: Roster, the unit that has him, the highlight on him, his card. */
  async card(id: string): Promise<void> {
    await this.hub();
    await this.key("3");
    for (let i = 0; i < 3 && !this.rosterIds().includes(id); i++) await this.key("1");
    await this.to(id);
    await this.key("Enter");
    expect(this.top.id).toBe("fCard");
  }
  count(): number {
    return (this.state.rosters[ME] as readonly string[]).length;
  }
}

async function open(save: FranchiseState): Promise<Office> {
  const r = new Office();
  await r.load(save);
  return r;
}

const summaryOf = (s: FranchiseState): TeamSummary => worker(prep, s).want({ op: "teamSummary", teamId: ME }, "teamSummary").summary;
const at = (s: FranchiseState, p: Position): TeamSummary["positions"][Position] => summaryOf(s).positions[p];
/** The save after these men are cut through the worker. */
function without(s: FranchiseState, ...ids: string[]): FranchiseState {
  const w = worker(prep, s);
  for (const id of ids) expect(w.want({ op: "makeMove", move: { sign: null, cut: id } }, "moveMade").answer).toEqual({ code: "accepted" });
  return structuredClone(w.state);
}
const after = (s: FranchiseState, ...reqs: FranchiseRequest[]): FranchiseState => {
  const w = worker(prep, s);
  for (const q of reqs) w.fs.handle(q);
  return structuredClone(w.state);
};
const nth = (n: number): string => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const hubNote = (r: Office): string => (r.row("5") as { note?: string }).note ?? "";
const OFF_WORDS = /front office|free agents|who goes|cut him|data-key="C"[^>]*aria-label="Cut/i;

// ---------------------------------------------------------------- the switch

describe("SA1, SA3: the switch follows the open franchise", () => {
  async function continued(r: Office, save: FranchiseState): Promise<string[]> {
    r.hh.call("storeFranchise", structuredClone(save));
    Object.assign(r.hh.app, { stack: [{ id: "title" }] });
    r.fives.length = 0;
    r.holdBack = "teams";
    r.hh.call("act", { id: "title" }, { key: "", label: "", on: true, action: "franchiseContinue" });
    await r.settle();
    expect(r.top.id).toBe("hub");
    const before = [...r.fives, r.row("5").label];
    await r.release();
    return [...before, ...r.fives, r.row("5").label];
  }

  it("on, then off, then on again, through Continue with the teams reply held back: no flash either way", async () => {
    const r = new Office();
    for (const [save, want] of [[ON, "Front office"], [OFF, "Trades"], [ON, "Front office"], [OFF, "Trades"]] as const) {
      expect([...new Set(await continued(r, save))]).toEqual([want]);
    }
    // The last one opened is off: nothing of the front office, on screen or asked.
    r.asked.length = 0;
    await r.key("3");
    await r.key("Enter");
    expect(r.rows().map((x) => x.action)).not.toContain("fCut");
    await r.key("c");
    expect(r.top.id).toBe("fCard");
    expect(r.asked.map((q) => q.op)).not.toContain("evaluateMove");
    await r.hub();
    expect(r.text()).not.toMatch(OFF_WORDS);
    await r.key("2");
    expect(r.asked.map((q) => q.op).filter((o) => ["freeAgents", "evaluateMove", "makeMove"].includes(o))).toEqual([]);
  });
});

// ---------------------------------------------------------------- where Cut is and is not

describe("Cut is only on the card of his own man", () => {
  it("not on the roster, another team's card, or Pick your guy's full roster; C there does nothing", async () => {
    const r = await open(ON);
    const noCut = async (where: string): Promise<void> => {
      expect(r.rows().map((x) => x.action), where).not.toContain("fCut");
      expect(r.text(), where).not.toMatch(/\bCut\b/);
      const id = r.top.id;
      r.asked.length = 0;
      await r.key("c");
      expect(r.top.id, where).toBe(id);
      expect(r.asked.map((q) => q.op), where).not.toContain("evaluateMove");
    };
    await r.key("3");
    await noCut("his roster");
    r.hh.call("openRoster", "T05");
    await r.settle();
    await noCut("their roster");
    await r.key("Enter");
    expect(r.top.id).toBe("fCard");
    await noCut("their card");
    await r.hub();
    await r.key("6");
    await r.key(r.rows().find((x) => x.label === "Full roster")?.key as string);
    expect(r.top.id).toBe("fRoster");
    await noCut("pick roster");
  });

  it("not on the draft recap's card, in a franchise with the switch on", async () => {
    const w = worker(prep);
    w.want({ op: "create", seed: 31, userTeam: ME, draftSlot: 1, standouts: true, closeCalls: false, office: { moves: true } }, "opened");
    const save = w.want({ op: "save" }, "saved").save;
    const r = new Office();
    r.hh.call("storeFranchise", structuredClone(save));
    r.hh.call("act", { id: "title" }, { key: "", label: "", on: true, action: "franchiseContinue" });
    await r.settle();
    expect(r.top.id).toBe("draft");
    // The worker finishes the draft; the room is told to look again.
    r.fs.handle({ op: "setAutoDraft", on: true });
    r.fs.handle({ op: "runDraft" });
    Object.assign(r.hh.app, { stack: [{ id: "title" }, { id: "draftRecap" }] });
    r.hh.call("act", r.top, { key: "", label: "", on: true, action: "recapRoster" });
    await r.settle();
    expect(r.top.id).toBe("fRoster");
    await r.key("Enter");
    expect(r.top.id).toBe("fCard");
    expect(r.rows().map((x) => x.action)).not.toContain("fCut");
    await r.key("c");
    expect(r.top.id).toBe("fCard");
  });
});

// ---------------------------------------------------------------- the card, the sheet, the cut

describe("SA2, SA10: C then Enter or a held C cuts nobody, C then 1 cuts him", () => {
  it("choices, the sheet's highlight on Keep him, double and held presses, then the cut and its status", async () => {
    const r = await open(ON);
    const id = at(ON, "WR").players.at(-1)?.id as string;
    const name = short(at(ON, "WR").players.at(-1)?.name as string);
    await r.card(id);
    expect(r.rows().map((x) => x.key)).toEqual([expect.any(String), expect.any(String), expect.any(String), expect.any(String), "C", "Esc"]);
    expect(r.row("C").label).toBe("Cut");

    await r.repeat("c");
    await r.repeat("C");
    expect(r.top.id, "held C").toBe("fCard");

    for (const k of ["Enter"]) {
      await r.key("c");
      expect(r.top.id).toBe("moveSheet");
      expect(r.rows().map((x) => [x.key, x.label])).toEqual([["1", "Cut him"], ["Esc", "Keep him"]]);
      expect(r.highlight).toBe(1);
      expect(r.model().title).toBe(`Cut ${name}?`);
      await r.repeat(k);
      expect(r.top.id, `held ${k}`).toBe("moveSheet");
      await r.key(k);
      expect(r.top.id, `${k} keeps him`).toBe("fCard");
      expect(r.count()).toBe(53);
    }
    await r.key("c");
    // Space may or may not press Keep him; either way it cuts nobody.
    await r.key(" ");
    expect(r.count(), "Space").toBe(53);
    if (r.top.id === "fCard") await r.key("c");
    expect(r.asked.map((q) => q.op)).not.toContain("makeMove");

    const list = [...r.rosterIds()];
    const i = list.indexOf(id);
    await r.key("1");
    expect(r.asked.filter((q) => q.op === "makeMove")).toEqual([{ op: "makeMove", move: { sign: null, cut: id } }]);
    expect(r.count()).toBe(52);
    expect(r.top.id).toBe("fRoster");
    expect(r.rosterIds()).not.toContain(id);
    const sel = (r.top as unknown as { sel: number }).sel;
    expect(r.rosterIds()[sel]).toBe(list[i + 1] ?? list[i - 1]);
    expect(r.status).toBe(`${name} is cut.`);
    expect(r.spoken.at(-1)).toBe(`${name} is cut.`);

    // He is on the free list as his own cut, and the list is four choices.
    await r.hub();
    await r.key("5");
    expect(r.rows().map((x) => x.key)).toEqual(["1", "2", "Esc"]);
    expect((r.row("2") as { note?: string }).note).toBe("52 of 53 on your roster");
    await r.key("2");
    expect(r.rows().map((x) => x.key)).toEqual(["1", "S", "Enter", "Esc"]);
    for (let n = 0; n < 12 && (r.row("1") as { note?: string }).note !== "WR"; n++) await r.key("1");
    expect(r.text()).toContain("52 of 53 on your roster.");
    expect(r.text()).toContain("You cut him");
    expect(r.text()).not.toContain("Signings are closed");
  });
});

describe("SA7: every number and place on the sheet matches the roster after the cut", () => {
  it("starter, backup, last man, a hurt man, and a position in his own order", async () => {
    const mine = summaryOf(ON);
    // The user's own order at RB: the third back goes up one.
    const ordered = after(ON, { op: "moveUpDepth", position: "RB", playerId: mine.positions.RB.players[2]?.id as string });
    const week1 = after(ON, { op: "simWeek", includeUser: true });
    const hurtId = at(week1, "CB").players[0]?.id as string;
    const hurt = withHurt(week1, [hurtId, 3]);
    expect(at(ordered, "RB").players[1]?.id).toBe(mine.positions.RB.players[2]?.id);
    const cases: [string, FranchiseState, Position, number][] = [
      ["starting QB", ON, "QB", 0],
      ["second RB in his own order", ordered, "RB", 1],
      ["last WR", ON, "WR", mine.positions.WR.players.length - 1],
      ["starting DL", ON, "DL", 0],
      ["hurt CB", hurt, "CB", at(hurt, "CB").players.findIndex((p) => p.id === hurtId)],
    ];
    for (const [what, save, pos, index] of cases) {
      const before = summaryOf(save);
      const out = (id: string): boolean => save === hurt && id === hurtId;
      const him = before.positions[pos].players[index] as TeamSummary["positions"][Position]["players"][number];
      const r = await open(save);
      await r.card(him.id);
      await r.key("c");
      const body = r.model().body as readonly string[];
      await r.key("1");
      const then = summaryOf(r.state);
      expect(then.playerCount, what).toBe(52);
      const healthy = (s: TeamSummary): typeof him[] => s.positions[pos].players.filter((p) => !out(p.id)) as typeof him[];
      const place = healthy(before).findIndex((p) => p.id === him.id);
      if (out(him.id)) expect(body[0], what).toBe(`${pos} ${him.overall}. Out 3 games.`);
      else {
        expect(body[0], what).toBe(`${pos} ${him.overall}, ${nth(place + 1)} at ${pos}.`);
        const next = healthy(then)[place];
        expect(body[1], what).toBe(next === undefined ? `He was last at ${pos}.` : `${short(next.name)}, ${next.overall}, moves up to ${nth(place + 1)}.`);
      }
      const ps = then.positions[pos];
      const have = `You'd have ${ps.count} ${{ QB: "quarterback", RB: "running back", WR: "wide receiver", DL: "defensive lineman", CB: "cornerback" }[pos as "QB"]}${ps.count === 1 ? "" : "s"}.`.replace("linemans", "linemen");
      const change = body.find((l) => l.startsWith("You'd have "));
      expect(change, `${what}: ${body.join(" | ")}`).toBeDefined();
      expect(change, what).toContain(have);
      for (const [word, unit] of [["Offense", "offense"], ["Defense", "defense"]] as const) {
        const [a, b] = [before.averages[unit] as number, then.averages[unit] as number];
        if (a === b) expect(change, what).not.toContain(word);
        else expect(change, what).toContain(`${word} ${a.toFixed(1)} to ${b.toFixed(1)}`);
      }
      expect(body, what).toContain("You can't sign him back this season.");
    }
  });
});

describe("the last man who may leave a position", () => {
  it.each([["TE", "tight end"], ["K", "kicker"]] as const)("%s: one above the minimum can be cut, at the minimum Cut is off with the words", async (pos, word) => {
    const ps = at(ON, pos);
    const reason = `you need ${ps.min} ${word}${ps.min === 1 ? "" : "s"}`;
    const ids = ps.players.map((p) => p.id);
    const spare = ids.length - ps.min;
    let save = ON;
    // Sign kickers or tight ends up to one above the minimum if the draft left none spare.
    if (spare < 1) {
      const free = worker(prep, ON).want({ op: "freeAgents" }, "freeAgents").players.find((p) => p.position === pos)?.id as string;
      save = after(without(ON, at(ON, "WR").players.at(-1)?.id as string), { op: "makeMove", move: { sign: free, cut: null } });
    } else if (spare > 1) save = without(ON, ...ids.slice(ps.min + 1));
    expect(at(save, pos).count).toBe(ps.min + 1);
    const r = await open(save);
    await r.card(at(save, pos).players[0]?.id as string);
    expect(r.row("C").on).toBe(true);
    await r.key("c");
    await r.key("1");
    expect(at(r.state, pos).count).toBe(ps.min);
    await r.card(at(r.state, pos).players[0]?.id as string);
    expect(r.row("C")).toMatchObject({ on: false, reason });
    r.asked.length = 0;
    await r.key("c");
    expect(r.top.id).toBe("fCard");
    expect(r.status).toBe(`Cut: ${reason}.`);
    expect(r.asked.map((q) => q.op)).not.toContain("evaluateMove");
  });
});

describe("a failed save", () => {
  it("says so in the spec's words and puts the roster, list and stored save back", async () => {
    const r = await open(ON);
    Object.assign(r.hh.app, { storage: true });
    const him = at(ON, "DL").players[1] as { id: string; name: string };
    await r.card(him.id);
    const list = [...r.rosterIds()];
    await r.key("c");
    disk.fail = true;
    try {
      await r.key("1");
      await r.settle();
    } finally {
      disk.fail = false;
    }
    expect(r.status).toBe(`Couldn't save. ${short(him.name)} wasn't cut.`);
    expect(r.count()).toBe(53);
    expect(r.state.rosters[ME]).toEqual(ON.rosters[ME]);
    expect(r.state.moves ?? []).toEqual(ON.moves ?? []);
    expect((r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save.rosters[ME]).toEqual(ON.rosters[ME]);
    expect(r.top.id).toBe("fRoster");
    expect(r.rosterIds()).toEqual(list);
    expect((r.top as unknown as { sel: number }).sel).toBeLessThan(list.length);
    await r.hub();
    expect(hubNote(r)).not.toContain("open roster spot");
    // And the next try goes through.
    await r.card(him.id);
    await r.key("c");
    await r.key("1");
    expect(r.count()).toBe(52);
  });
});

describe("SA15: cutting your guy", () => {
  it.each(["trained", "named, not yet trained"])("%s: warns first; the hub says he is gone if he had trained, also after a reload, and another can be picked", async (how) => {
    const named = worker(prep, ON);
    const c = named.want({ op: "trainingView" }, "training").view.candidates.find((x) => x.starter && x.star !== null && x.position === "WR") as { playerId: string; name: string };
    let save = after(ON, { op: "setProject", playerId: c.playerId });
    if (how === "trained") {
      const choices = worker(prep, save).want({ op: "trainingView" }, "training").view.project?.choices ?? [];
      save = after(save, { op: "trainProject", rating: choices.find((x) => x.blocked === null)?.rating as string });
      expect(save.training?.log.length).toBeGreaterThan(0);
    }
    const last = c.name.split(" ").slice(1).join(" ");
    const r = await open(save);
    await r.card(c.playerId);
    await r.key("c");
    expect(r.model().body).toContain(`${last} is your guy. If you cut him, you'll pick another.`);
    await r.key("1");
    await r.hub();
    const gone = `${last} is gone. Pick your guy`;
    // Ruled 2026-12-26: a guy who never trained is not in the save once he is cut, so the hub asks plainly.
    const want = how === "trained" ? gone : "Pick your guy";
    const check = (x: Office): void => {
      const words = x.rows().map((y) => `${y.label} ${(y as { note?: string }).note ?? ""}`).join(" | ") + x.text();
      expect(x.row("6").label).toBe(want);
      expect(words).not.toContain("was traded");
    };
    check(r);
    const again = await open(r.state);
    check(again);
    await again.key("6");
    expect(again.top.id).toBe("pickGuy");
    await again.key("1");
    expect(again.state.training?.project).not.toBe(c.playerId);
    expect(again.state.training?.project).toBeTruthy();
  });
});

// ---------------------------------------------------------------- the hub, the weeks and the deadline

describe("SA16, SA4: open spots, Play and Sim, and the way to Trade", () => {
  it("the hub's note at 53, 52 and 51, and 5 then 1 opens Trade and Esc walks back to row 5", async () => {
    const wr = at(ON, "WR").players.map((p) => p.id);
    const one = without(ON, wr.at(-1) as string);
    for (const [save, spot] of [[ON, ""], [one, "1 open roster spot. "], [without(one, at(ON, "DL").players.at(-1)?.id as string), "2 open roster spots. "]] as const) {
      const r = await open(save);
      expect(hubNote(r)).toBe(`${spot}Trades open until after week 9.`);
      expect([r.row("1").on, r.row("2").on]).toEqual([true, true]);
    }
    const r = await open(one);
    await r.key("5");
    expect(r.top.id).toBe("office");
    expect((r.row("1") as { note?: string }).note).toBe("Open until after week 9");
    await r.key("1");
    expect(r.stack.map((o) => o.id).slice(1, 3)).toEqual(["hub", "office"]);
    expect(r.top.id).toMatch(/trade/i);
    await r.key("Escape");
    expect(r.top.id).toBe("office");
    expect(r.highlight).toBe(0);
    await r.key("Escape");
    expect(r.top.id).toBe("hub");
    expect(r.rows()[r.highlight]?.key).toBe("5");
    await r.key("2");
    expect(r.top.id).toBe("weekResults");
    await r.hub();
    await r.key("1");
    expect(r.top.id).toBe("pregame");
    await r.key("1");
    expect((r.hh.app["game"] as unknown as { franchise?: string }).franchise).toBeDefined();
  });
});

describe("SA5: closed exactly when the worker says so", () => {
  const view = (s: FranchiseState): SeasonView => worker(prep, s).want({ op: "seasonView" }, "season").view;
  function agrees(s: FranchiseState, step: string): string | null {
    const w = worker(prep, s);
    const v = w.want({ op: "seasonView" }, "season").view;
    const team = summaryOf(s);
    const cut = team.positions.WR.players.at(-1)?.id as string;
    const a = w.want({ op: "evaluateMove", move: { sign: null, cut } }, "move").preview.answer;
    const mine = movesClosed(v);
    expect(mine, `${step}: worker ${JSON.stringify(a)}`).toBe(moveOff(a, { nick: String, phase: v.phase }));
    return mine;
  }

  it("a whole season, with a half played week and a game in progress on both sides of the deadline", async () => {
    let s = ON;
    const seen: [string, string | null][] = [];
    const step = (name: string): void => void seen.push([name, agrees(s, name)]);
    const probe = (when: string): void => {
      step(`${when} open`);
      const v = view(s);
      const week = s.season.schedule.filter((g) => g.week === v.openWeek && g.home !== ME && g.away !== ME);
      const half = after(s, { op: "simGame", gameId: (week[0] as { id: string }).id });
      expect(agrees(half, `${when} half week`)).toBe("finish this week's games first");
      const playing = after(s, { op: "startUserGame" });
      expect(agrees(playing, `${when} game in progress`)).toBe("finish or quit your game first");
    };
    probe("week 1");
    s = after(s, { op: "simTo", week: 12 });
    expect(view(s).tradeClosed).not.toBeNull();
    probe("after the deadline");
    expect(seen.filter(([n]) => n.endsWith("open")).map(([, r]) => r)).toEqual([null, null]);

    // The App after the deadline: signings stay open, and the closed reasons are not the deadline's.
    const r = await open(s);
    expect(hubNote(r)).toMatch(/Trading closed after week 9\.$/);
    await r.key("5");
    expect(r.row("1").on).toBe(false);
    expect(r.row("2").on).toBe(true);
    await r.key("1");
    expect(r.top.id).toBe("office");
    await r.hub();
    await r.card(at(s, "WR").players.at(-1)?.id as string);
    expect(r.row("C").on).toBe(true);

    for (const [made, why] of [[after(s, { op: "startUserGame" }), "finish or quit your game first"], [after(s, { op: "simGame", gameId: (s.season.schedule.find((g) => g.week === view(s).openWeek && g.home !== ME && g.away !== ME) as { id: string }).id }), "finish this week's games first"]] as const) {
      const x = await open(made);
      await x.card(at(made, "WR").players.at(-1)?.id as string);
      expect(x.row("C")).toMatchObject({ on: false, reason: why });
      x.asked.length = 0;
      await x.key("c");
      expect(x.top.id).toBe("fCard");
      expect(x.status).toBe(`Cut: ${why}.`);
      await x.hub();
      await x.key("5");
      expect(x.top.id, "Front office stays on").toBe("office");
      await x.key("2");
      expect(x.text()).toContain(`Signings are closed: ${why}.`);
    }

    s = after(s, { op: "simTo", week: 19 });
    step("playoffs");
    let x = await open(s);
    expect(x.row("5")).toMatchObject({ label: "Front office", on: false, reason: "closed for the playoffs" });
    await x.key("5");
    expect([x.top.id, x.status]).toEqual(["hub", "Front office: closed for the playoffs."]);
    s = after(s, { op: "simTo", week: 23 });
    step("complete");
    x = await open(s);
    expect(x.row("5")).toMatchObject({ on: false, reason: "the season is complete" });
    expect(seen.slice(-2).map(([, why]) => why)).toEqual(["closed for the playoffs", "the season is complete"]);
  });
});

// ---------------------------------------------------------------- the words

describe("SA11: every MoveAnswer has section 5's sentence", () => {
  const nick = (): string => "Comets";
  const cases: [MoveAnswer, string | null][] = [
    [{ code: "accepted" }, null],
    [{ code: "movesOff" }, "this franchise has no signings or cuts"],
    [{ code: "windowClosed", reason: "draft" } as MoveAnswer, "the draft isn't over"],
    [{ code: "windowClosed", reason: "postseason" } as MoveAnswer, "closed for the playoffs"],
    [{ code: "windowClosed", reason: "weekInProgress" } as MoveAnswer, "finish this week's games first"],
    [{ code: "gameInProgress" } as MoveAnswer, "finish or quit your game first"],
    ...(["empty", "duplicate", "nothing"].map((reason) => [{ code: "badMove", reason } as unknown as MoveAnswer, "this move can't be made"]) as [MoveAnswer, string][]),
    [{ code: "unknownPlayer", playerId: "x" } as MoveAnswer, "this move can't be made"],
    [{ code: "notYourPlayer", playerId: "x" } as MoveAnswer, "this move can't be made"],
    [{ code: "notFree", teamId: "T05" } as MoveAnswer, "he's with the Comets now"],
    [{ code: "cutThisSeason" } as MoveAnswer, "you cut him this season"],
    [{ code: "rosterFull", count: 54, rosterSize: 53 } as MoveAnswer, "you'd have 54 players, the most is 53"],
    [{ code: "positionMax", position: "RB", count: 7, max: 6 } as MoveAnswer, "you'd have 7 running backs, the most is 6"],
    [{ code: "positionMin", position: "TE", count: 1, min: 2 } as MoveAnswer, "you need 2 tight ends"],
    [{ code: "noJerseyNumber" } as MoveAnswer, "no free number for him"],
  ];
  it.each(cases)("%j", (answer, words) => {
    expect(moveOff(answer, { nick, phase: "regularSeason" })).toBe(words);
  });
  it("the postseason reads by the phase", () => {
    expect(moveOff({ code: "windowClosed", reason: "postseason" } as MoveAnswer, { nick, phase: "complete" })).toBe("the season is complete");
  });
});
