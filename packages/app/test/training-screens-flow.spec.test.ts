// Spec tests for the training screens (docs/specs/m5-your-guy-design.md: Flow, Screens 1 to 3 and 5,
// States, YG1 to YG3, YG7, YG8, YG10; docs/specs/m5-your-guy-systems.md wins on rules). Expected words
// and numbers come from the spec and from the save, never from the build's own text helpers. The App
// runs over a real FranchiseSession in Node; a state that is rare in a real league is a real view with
// only the facts the state names changed.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, StarDistance, TrainingCandidate, TrainingProjectView, TrainingView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { ScreenModel, ScreenRow } from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
beforeAll(() => {
  installFakeDom(1280, 720);
  const kept = new Map<string, string>();
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
});

// ---------------------------------------------------------------- the spec's words

/** training.json's ratings, as the screens' sentences name them. */
const LABEL: Record<string, string> = { speed: "Speed", hands: "Hands", routeRunning: "Route running", accuracy: "Accuracy", throwPower: "Throw power", elusiveness: "Elusiveness", ballSecurity: "Ball security", runBlock: "Run block", passRush: "Pass rush", runStop: "Run stop", strength: "Strength", ballSkills: "Ball skills", coverage: "Coverage", kickPower: "Kick power", kickAccuracy: "Kick accuracy" };
const label = (r: string): string => LABEL[r] as string;
const last = (name: string): string => name.split(" ").slice(1).join(" ");
const initial = (name: string): string => `${name.charAt(0)}. ${last(name)}`;
const toGo = (n: number): string => `${n} ${n === 1 ? "training" : "trainings"} to go`;
/** "No copy links a gain to a result" (YG10) and "His training paid off" (Rejected). */
const CAUSAL = /paid off|pays? off|thanks to|because|due to|after (his )?training|training (helped|worked|made)|led to|credit(ed)? to|so he|earned/i;

// ---------------------------------------------------------------- the App over a real worker session

const nothing = (): unknown => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });

class Rig {
  readonly g = simGame(1, "away");
  readonly hh = appHarness({ matchup: this.g.matchup, human: this.g.human, settings: {} });
  readonly fs = new FranchiseSession(prepared, (m: FromWorker) => this.hh.call("onWorker", structuredClone(m)));
  private readonly held: { id?: number; req: FranchiseRequest }[] = [];
  readonly spoken: string[] = [];
  /** Every text drawn, for YG10. */
  readonly drawn: string[] = [];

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
    for (let q = this.held.shift(); q !== undefined; q = this.held.shift()) this.fs.handle(structuredClone(q.req), q.id);
  }
  async settle(): Promise<void> {
    do {
      this.pump();
      await (this.hh.app as unknown as { queue: Promise<void> }).queue;
    } while (this.held.length > 0);
  }
  async key(k: string): Promise<void> {
    this.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  get stack(): { id: string }[] {
    return this.hh.app["stack"] as unknown as { id: string }[];
  }
  top(): string {
    return (this.stack.at(-1) as { id: string }).id;
  }
  get season(): { training: TrainingView } {
    return (this.hh.app["fr"] as unknown as { season: { training: TrainingView } }).season;
  }
  get view(): TrainingView {
    return this.season.training;
  }
  get him(): TrainingProjectView {
    return this.view.project as TrainingProjectView;
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  get status(): string {
    return this.hh.app["status"] as unknown as string;
  }
  rows(): readonly ScreenRow[] {
    const { rows } = this.hh.call<ScreenModel>("screenModel");
    // YG1, on every screen any test here looks at.
    expect(rows.length, this.top()).toBeLessThanOrEqual(7);
    expect(rows.filter((r) => /^guy(Pick:|Drill:|Change)/.test(r.action)).length, this.top()).toBeLessThanOrEqual(5);
    return rows;
  }
  row(k: string): ScreenRow {
    const r = this.rows().find((x) => x.key === k);
    if (r === undefined) throw new Error(`no row ${k} on ${this.top()}`);
    return r;
  }
  text(): string {
    this.rows();
    const t = this.hh.call<FakeEl>("menuFrame").textContent;
    this.drawn.push(t, this.status);
    return t;
  }
  /** A worker request outside the App's own flow, then the App's fresh view of the season. */
  async ask(req: FranchiseRequest): Promise<FranchiseReply> {
    const out: FranchiseReply[] = [];
    const s = new FranchiseSession(prepared, (m) => void (m.t === "franchise" && out.push(structuredClone(m.res))));
    s.handle({ op: "load", save: structuredClone(this.state) });
    s.handle(req);
    const r = out.at(-1) as FranchiseReply;
    await this.load(s.current as FranchiseState);
    return r;
  }
  async load(save: FranchiseState): Promise<void> {
    this.fs.handle({ op: "load", save: structuredClone(save) });
    this.hh.call("storeFranchise", structuredClone(save));
    await this.home();
    expect(this.top()).toBe("hub");
  }
  async home(): Promise<void> {
    this.hh.call("openHub");
    await this.settle();
  }
  /** Sims the open week with the hub's row, back to the hub; returns week results' text. */
  async simWeek(): Promise<string> {
    await this.home();
    await this.key("2");
    expect(this.top()).toBe("weekResults");
    const t = this.text();
    await this.key(" ");
    await this.home();
    return t;
  }
  /** Shows a view that differs from the worker's only in what a state names. */
  show(over: Partial<TrainingView>): void {
    this.season.training = { ...this.view, ...over };
  }
}

const mine = (s: FranchiseState): NonNullable<FranchiseState["training"]>["log"] => (s.training?.log ?? []).filter((e) => e.teamId === s.settings.userTeam);

const drafts = new Map<number, FranchiseState>();
/** A drafted league, week 1 open, nobody named. */
function drafted(seed: number): FranchiseState {
  let s = drafts.get(seed);
  if (s === undefined) {
    const fs = new FranchiseSession(prepared, () => undefined);
    fs.handle({ op: "create", seed, userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: false });
    fs.handle({ op: "setAutoDraft", on: true });
    fs.handle({ op: "runDraft" });
    s = structuredClone(fs.current as FranchiseState);
    drafts.set(seed, s);
  }
  return structuredClone(s);
}

async function opened(seed: number): Promise<Rig> {
  const r = new Rig();
  await r.load(drafted(seed));
  return r;
}

/** Names him through the worker (any position, any depth), then shows the hub. */
async function named(seed: number, want: (c: TrainingCandidate, all: readonly TrainingCandidate[]) => boolean): Promise<Rig> {
  const r = await opened(seed);
  const c = r.view.candidates.find((x) => want(x, r.view.candidates));
  if (c === undefined) throw new Error(`seed ${seed}: nobody fits`);
  await r.ask({ op: "setProject", playerId: c.playerId });
  expect(r.him.playerId).toBe(c.playerId);
  return r;
}

const away = (lo: number, hi = lo) => (c: TrainingCandidate): boolean => c.starter && c.star !== null && c.star.trainingsToGo >= lo && c.star.trainingsToGo <= hi;
const SEEDS = [1, 2, 3, 4, 5, 6];
const MORE = [...SEEDS, 7, 8, 9, 10, 11, 12];
/** The first of a few leagues whose team has someone who fits. */
async function someone(want: (c: TrainingCandidate) => boolean): Promise<Rig> {
  for (const s of MORE) {
    const r = await opened(s);
    if (r.view.candidates.some(want)) return named(s, want);
  }
  throw new Error("nobody fits in any league");
}

const skillOf = (s: FranchiseState, id: string, rating: string): number => {
  const p = s.players.find((x) => x.id === id) as unknown as { ratings: Record<string, number>; skills: Record<string, number> };
  const drafted0 = p.ratings[rating] ?? p.skills[rating];
  if (drafted0 === undefined) throw new Error(rating);
  return drafted0 + (s.training?.log ?? []).filter((e) => e.playerId === id && e.rating === rating).reduce((n, e) => n + e.points, 0);
};

/** Trades him to the first team that takes him for one of its players at his position. */
async function tradeAway(r: Rig): Promise<void> {
  const { playerId, position } = r.him;
  for (const partner of Object.keys(r.state.rosters).filter((x) => x !== r.state.settings.userTeam)) {
    for (const get of (r.state.rosters[partner] as readonly string[]).filter((x) => r.state.players.find((p) => p.id === x)?.position === position)) {
      const a = await r.ask({ op: "proposeTrade", offer: { partner, give: [playerId], get: [get] } });
      if (a.op === "tradeProposed" && a.trade !== null) return;
    }
  }
  throw new Error("no team took him");
}

// ---------------------------------------------------------------- pick your guy

describe("Screens 1: Pick your guy", () => {
  it("the title, the promise, up to five starters in the spec's form, Full roster and Not now; picking needs one key", async () => {
    for (const seed of SEEDS) {
      const r = await opened(seed);
      expect(r.row("6").label).toBe("Pick your guy");
      await r.key("6");
      expect(r.top()).toBe("pickGuy");
      const text = r.text();
      expect(text).toContain("Pick your guy");
      expect(text).toContain("Train him every week. At 90 in a star rating, star plays turn on.");
      const rows = r.rows();
      expect(rows.slice(-2).map((x) => [x.key, x.label])).toEqual([[String(rows.length - 1), "Full roster"], ["Esc", "Not now"]]);
      const listed = rows.filter((x) => x.action.startsWith("guyPick:")).map((x) => r.view.candidates.find((c) => `guyPick:${c.playerId}` === x.action) as TrainingCandidate);
      expect(listed.length).toBeLessThanOrEqual(5);
      listed.forEach((c, i) => {
        const s = c.star as StarDistance;
        expect(rows[i]?.label).toBe(`${initial(c.name)}, ${c.position}. ${label(s.rating)} ${s.value}. ${toGo(90 - s.value)}.`);
      });
      const able = r.view.candidates.filter((c) => c.starter && c.star !== null && c.star.value >= 80 && c.star.value <= 89);
      if (able.length === 0) continue;
      expect(listed).toHaveLength(Math.min(5, able.length));
      for (const c of listed) expect(able).toContain(c);
      // "those 3 to 8 trainings away first": nobody else comes before one of them, or takes his place.
      const wait = (c: TrainingCandidate): boolean => (c.star as StarDistance).trainingsToGo >= 3 && (c.star as StarDistance).trainingsToGo <= 8;
      const firsts = listed.filter(wait).length;
      expect(listed.slice(0, firsts).every(wait)).toBe(true);
      expect(firsts).toBe(Math.min(5, able.filter(wait).length));
      // Systems open question 2: an 89 is allowed but never suggested first.
      if (listed.length > 1 && able.some((c) => (c.star as StarDistance).value < 89)) expect((listed[0]?.star as StarDistance).value).toBeLessThan(89);
      await r.key("1");
      expect(r.him.playerId).toBe(listed[0]?.playerId);
      expect(r.state.training?.project).toBe(listed[0]?.playerId);
    }
  });

  it("Full roster: Enter picks, a backup says his snaps, and OL, LB and P are off with the reason", async () => {
    const r = await opened(1);
    await r.key("6");
    await r.key(r.rows().find((x) => x.label === "Full roster")?.key as string);
    expect(r.top()).toBe("fRoster");
    const seen = new Set<string>();
    let backup: string | null = null;
    for (let unit = 0; unit < 3; unit++) {
      const top = r.stack.at(-1) as unknown as { unit: number; sel: number };
      Object.assign(top, { unit, sel: 0 });
      const lines = r.hh.call<{ p: { id: string; position: string } }[]>("rosterLines", top);
      for (let i = 0; i < lines.length; i++) {
        top.sel = i;
        const c = r.view.candidates.find((x) => x.playerId === lines[i]?.p.id) as TrainingCandidate;
        const enter = r.row("Enter");
        const none = ["QB", "OL", "LB", "P"].includes(c.position);
        expect(enter.on, `${c.name} ${c.position}`).toBe(!none);
        if (none) expect(enter.reason).toBe(c.position === "QB" ? "quarterbacks can't train yet" : "no star plays at this position");
        // M5 rosters slice B: a man in the rotation says his snaps, starter or not; a kicker plays none, so a backup still says he may not play.
        if (!none && c.position !== "K") expect(r.text(), `${c.name} starter ${c.starter}`).toMatch(/Plays about \d+% of snaps\./);
        if (!none) expect(r.text().includes("Backup. May not play."), `${c.name} starter ${c.starter}`).toBe(c.position === "K" && !c.starter);
        seen.add(c.position);
        if (!none && !c.starter) backup = c.playerId;
      }
    }
    expect([...seen].sort()).toEqual(["CB", "DL", "K", "LB", "OL", "P", "QB", "RB", "S", "TE", "WR"]);
    expect(backup).not.toBeNull();
    const top = r.stack.at(-1) as unknown as { unit: number; sel: number };
    // The last unit walked is not always his: find him again.
    for (let unit = 0; unit < 3; unit++) {
      top.unit = unit;
      const at = r.hh.call<{ p: { id: string } }[]>("rosterLines", top).findIndex((l) => l.p.id === backup);
      if (at < 0) continue;
      top.sel = at;
      break;
    }
    await r.key("Enter");
    expect(r.state.training?.project).toBe(backup);
  });

  it("nobody can reach 90: says so and lists the five closest starters", async () => {
    const r = await opened(1);
    const far = r.view.candidates.map((c, i): TrainingCandidate => (c.star === null ? c : { ...c, star: { ...c.star, value: 78 - (i % 9), trainingsToGo: 12 + (i % 9), reachable: false } }));
    const order = [...far].sort((a, b) => (a.star?.trainingsToGo ?? 99) - (b.star?.trainingsToGo ?? 99));
    r.show({ candidates: order });
    r.stack.push({ id: "pickGuy" });
    expect(r.text()).toContain("Nobody can reach 90 this season.");
    const picks = r.rows().filter((x) => x.action.startsWith("guyPick:"));
    expect(picks).toHaveLength(5);
    const closest = order.filter((c) => c.starter && c.star !== null).slice(0, 5).map((c) => c.star?.trainingsToGo);
    expect(picks.map((x) => order.find((c) => x.action === `guyPick:${c.playerId}`)?.star?.trainingsToGo)).toEqual(closest);
  });
});

// ---------------------------------------------------------------- his screen

describe("Screens 2 and 3: the hub row, his screen and the drills", () => {
  it("the hub row and his screen read as the spec writes them", async () => {
    const r = await someone((c) => away(3, 8)(c) && c.position !== "K");
    const p = r.him;
    const n = p.star.trainingsToGo;
    const row = r.row("6");
    expect(`${row.label}. ${row.note ?? ""}`).toBe(`Your guy: ${last(p.name)}. ${toGo(n)}. Ready to train.`);
    await r.key("6");
    expect(r.top()).toBe("guy");
    const text = r.text();
    expect(text).toContain(`${initial(p.name)}, ${p.position}, #${p.number}`);
    expect(text.toUpperCase()).toContain(toGo(n).toUpperCase());
    expect(text).toContain(`${label(p.star.rating)} ${p.star.value}. Star plays start at 90. Trainings left this season: 10.`);
    const rows = r.rows();
    expect(rows.map((x) => x.key)).toEqual(["1", "2", "3", "4", "Esc"]);
    expect(rows[3]?.label).toBe("Change your guy");
    expect(rows[4]?.label).toBe("Back");
    p.choices.forEach((c, i) => {
      expect(rows[i]?.label).toBe(`${label(c.rating)}: ${c.from} to ${c.to}`);
      expect(rows[i]?.note).toContain(c.star ? "Star rating." : "Too small to notice in a game.");
      expect(rows[i]?.note?.includes("Too small") && c.star).toBe(false);
    });
  });

  it("YG2: every drill at every position gives the number on its row, on the screen, in the save and on the roster", async () => {
    const positions = ["RB", "WR", "TE", "DL", "CB", "S", "K"];
    for (const position of positions) {
      const r = await named(2, (c) => c.position === position && c.starter);
      const id = r.him.playerId;
      await r.key("6");
      for (const k of ["1", "2", "3"]) {
        const row = r.rows().find((x) => x.key === k);
        if (row === undefined || !row.action.startsWith("guyDrill:")) continue;
        const rating = row.action.slice("guyDrill:".length);
        const [, from, to] = /: (\d+) to (\d+)$/.exec(row.label) as unknown as [string, string, string];
        expect(skillOf(r.state, id, rating), `${position} ${rating} before`).toBe(Number(from) + (r.him.choices.find((c) => c.rating === rating)?.chosen === true ? 1 : 0));
        await r.key(k);
        expect(skillOf(r.state, id, rating), `${position} ${rating}`).toBe(Number(to));
        expect(Number(to)).toBe(Number(from) + 1);
        // "After a drill: Speed 86, now 87. 3 to go."; its row is this week's, and the others can still be switched to.
        const star = r.him.star;
        const tail = star.value >= 90 ? "Star plays are on." : star.value + r.view.trainingsLeft >= 90 ? `${90 - star.value} to go.` : "Can't reach 90 this season.";
        expect(r.status).toContain(`${label(rating)} ${from}, now ${to}. ${tail}`);
        expect(r.spoken.at(-1)).toContain(`${label(rating)} ${to}. ${tail}`);
        const now = r.rows().filter((x) => x.action.startsWith("guyDrill:"));
        expect(now.filter((x) => (x.note ?? "").startsWith("This week's training")).map((x) => x.action)).toEqual([row.action]);
        expect(now.every((x) => x.on)).toBe(true);
        expect(mine(r.state)).toHaveLength(1);
        r.text();
      }
      const kept = mine(r.state)[0] as { rating: string };
      const want = skillOf(r.state, id, kept.rating);
      // Half the positions also play the week, which must not move the number.
      if (positions.indexOf(position) % 2 === 0) await r.simWeek();
      const sum = await new Promise<FranchiseReply>((res) => {
        const s = new FranchiseSession(prepared, (m) => void (m.t === "franchise" && m.res.op === "teamSummary" && res(m.res)));
        s.handle({ op: "load", save: structuredClone(r.state) });
        s.handle({ op: "teamSummary", teamId: r.state.settings.userTeam });
      });
      if (sum.op !== "teamSummary") throw new Error(sum.op);
      const shown = Object.values(sum.summary.positions).flatMap((x) => x.players).find((x) => x.id === id) as unknown as { ratings: Record<string, number>; skills: Record<string, number> };
      expect({ ...shown.ratings, ...shown.skills }[kept.rating], `${position} after the week`).toBe(want);
      for (const t of r.drawn) expect(t).not.toMatch(CAUSAL);
    }
  });

  it("YG3: the shown number of trainings reaches 90, one fewer does not, and the countdown drops by one each time", async () => {
    for (const n of [1, 3, 5]) {
      const r = await someone(away(n));
      const { rating } = r.him.star;
      const id = r.him.playerId;
      for (let left = n; left > 0; left--) {
        await r.home();
        expect(r.row("6").note, `${left} left`).toContain(`${toGo(left)}.`);
        expect(skillOf(r.state, id, rating)).toBe(90 - left);
        await r.key("6");
        await r.key(r.rows().find((x) => x.action === `guyDrill:${rating}`)?.key as string);
        if (left > 1) await r.simWeek();
      }
      expect(skillOf(r.state, id, rating)).toBe(90);
      expect(r.text().toLowerCase()).toContain("star plays are on");
      await r.home();
      expect(r.row("6").note).toContain("Star plays are on.");
    }
  });

  it("at 90 the drill's words are \"Star plays are on.\", and drills still work", async () => {
    const r = await someone(away(1));
    const { rating } = r.him.star;
    await r.key("6");
    await r.key(r.rows().find((x) => x.action === `guyDrill:${rating}`)?.key as string);
    expect(r.rows().filter((x) => x.action.startsWith("guyDrill:")).every((x) => x.on)).toBe(true);
    const text = `${r.text()} ${r.status}`;
    expect(text).toContain("Star plays are on.");
    expect(text).not.toMatch(/white star/i);
  });

  it("a drill that would put 90 out of reach says so on its row, and only such a drill", async () => {
    const r = await someone(away(10));
    await r.key("6");
    const rows = r.rows().filter((x) => x.action.startsWith("guyDrill:"));
    for (const x of rows) expect(/out of reach/.test(x.note ?? ""), x.label).toBe(x.action !== `guyDrill:${r.him.star.rating}`);
    // Take it: 90 is gone, and the screen says that in place of the countdown.
    await r.key(rows.find((x) => /out of reach/.test(x.note ?? ""))?.key as string);
    const text = r.text();
    expect(text).toContain("Can't reach 90 this season");
    expect(text).not.toMatch(/trainings? to go/i);
    await r.home();
    expect(r.row("6").note).toContain("Can't reach 90 this season.");
  });

  it("you can change him any week, and Change your guy never lists him", async () => {
    const r = await someone(away(3, 8));
    const was = r.him.playerId;
    await r.key("6");
    await r.key("4");
    expect(r.top()).toBe("pickGuy");
    expect(r.rows().some((x) => x.action === `guyPick:${was}`)).toBe(false);
    await r.key("1");
    expect(r.him.playerId).not.toBe(was);
    expect(r.view.trainingsLeft).toBe(10);
  });
});

// ---------------------------------------------------------------- the weeks

describe("the weeks: YG7, YG8, Week results and the season's end", () => {
  it("simmed without choosing: one training a week until ten are used, his lines add up, then the drills are off", async () => {
    const r = await someone((c) => away(3, 8)(c) && ["WR", "TE", "RB"].includes(c.position));
    const id = r.him.playerId;
    const name = last(r.him.name);
    let sawBye = false;
    for (let week = 1; week <= 12; week++) {
      const before = mine(r.state).length;
      const starBefore = r.him.star;
      const text = await r.simWeek();
      const log = mine(r.state);
      const trained = week <= 10;
      expect(log.length - before, `week ${week}`).toBe(trained ? 1 : 0);
      const e = log.at(-1) as (typeof log)[number];
      if (trained) {
        expect(e).toMatchObject({ week, playerId: id });
        // The first time, his star rating closest to 90; then his last drill.
        if (week === 1) expect(e.rating).toBe(starBefore.rating);
        else expect(e.rating).toBe(log.at(-2)?.rating);
        const now = skillOf(r.state, id, e.rating);
        expect(text).toContain(`${name} trained ${label(e.rating).toLowerCase()}: ${now - 1}, now ${now}.`);
      } else expect(text).not.toContain(`${name} trained`);

      // His game line: on a bye, none.
      const g = r.state.season.schedule.find((x) => x.week === week && [x.home, x.away].includes(r.state.settings.userTeam));
      if (g === undefined) sawBye = true;
      const line = g === undefined ? undefined : r.state.training?.lines.find((l) => l.gameId === g.id)?.players[id];
      expect(text.includes(`${name}: `), `week ${week} game line`).toBe(line !== undefined);
      if (line !== undefined) expect(text).toContain(`Star plays: ${line.starPlays}.`);

      // YG7, from the stored lines: the hub's season line is their sum.
      const lines = (r.state.training?.lines ?? []).flatMap((l) => (l.players[id] === undefined ? [] : [l.players[id]]));
      const sum = (f: (l: (typeof lines)[number]) => number | undefined): number => lines.reduce((n, l) => n + (f(l) ?? 0), 0);
      const hub = r.text();
      if (lines.length > 0) {
        const m = new RegExp(`${name} for your team, playoffs included: (\\d+) games?, (\\d+) (?:catch|catches|carry|carries), (-?[\\d,]+) yds.*?Star plays: (\\d+)\\.`).exec(hub);
        expect(m, hub).not.toBeNull();
        const rb = r.him.position === "RB";
        expect((m as RegExpExecArray).slice(1).map((x) => Number(x.replace(",", "")))).toEqual([lines.length, sum((l) => (rb ? l.rushing?.attempts : l.receiving?.catches)), sum((l) => (rb ? l.rushing?.yards : l.receiving?.yards)), sum((l) => l.starPlays)]);
      }
      if (week === 10) {
        await r.key("6");
        const drills = r.rows().filter((x) => x.action.startsWith("guyDrill:"));
        expect(drills.map((x) => [x.on, x.reason])).toEqual(drills.map(() => [false, "no training left this season"]));
        expect(r.text()).toContain("Trainings left this season: 0.");
        await r.home();
        expect(r.row("6").note).not.toContain("Ready to train");
      }
    }
    expect(mine(r.state)).toHaveLength(10);
    expect(sawBye || r.state.season.schedule.some((x) => x.week > 12)).toBe(true);
    for (const t of r.drawn) expect(t).not.toMatch(CAUSAL);
  });

  it("a bye week: training works and week results have no game line", async () => {
    const byeOf = (s: FranchiseState): number => [...Array(18).keys()].map((i) => i + 1).find((w) => !s.season.schedule.some((x) => x.week === w && [x.home, x.away].includes(s.settings.userTeam))) as number;
    // The league with the earliest bye, so few weeks are simmed before it.
    const r = await named(SEEDS.reduce((a, b) => (byeOf(drafted(b)) < byeOf(drafted(a)) ? b : a)), away(3, 8));
    const bye = byeOf(r.state);
    // Spend nothing until the bye: name him that week.
    await r.ask({ op: "setProject", playerId: null });
    const pick = r.view.candidates.find(away(3, 8)) as TrainingCandidate;
    if (bye > 1) await r.ask({ op: "simTo", week: bye });
    await r.ask({ op: "setProject", playerId: pick.playerId });
    await r.key("6");
    await r.key("1");
    expect(mine(r.state).at(-1)).toMatchObject({ week: bye, playerId: pick.playerId });
    const text = await r.simWeek();
    expect(text).toContain(`${last(pick.name)} trained `);
    expect(text).not.toContain(`${last(pick.name)}: `);
  });

  it("a game or the week in progress: drills off, \"finish this week's games first\"", async () => {
    const r = await someone(away(3, 8));
    const off = async (): Promise<void> => {
      await r.home();
      await r.key("6");
      const drills = r.rows().filter((x) => x.action.startsWith("guyDrill:"));
      expect(drills).toHaveLength(r.him.choices.length);
      for (const d of drills) {
        expect(d.on).toBe(false);
        expect(d.reason).toContain("finish this week's games first");
      }
      const log = JSON.stringify(r.state.training);
      await r.key("1");
      expect(JSON.stringify(r.state.training)).toBe(log);
    };
    const start = structuredClone(r.state);
    const other = start.season.schedule.find((x) => x.week === 1 && ![x.home, x.away].includes(start.settings.userTeam)) as { id: string };
    await r.ask({ op: "simGame", gameId: other.id });
    await off();
    await r.load(start);
    r.fs.handle({ op: "startUserGame" });
    await r.settle();
    await off();
  });

  it("season over: drills off, \"your season is over\", and his final line stays", async () => {
    const r = await someone((c) => away(3, 8)(c) && c.position !== "K");
    const name = last(r.him.name);
    await r.ask({ op: "simTo", week: 18 });
    await r.simWeek();
    for (let i = 0; i < 6 && r.state.phase !== "complete"; i++) await r.ask({ op: "simWeek", includeUser: true });
    expect(r.state.phase).toBe("complete");
    await r.home();
    const games = r.him.season.games;
    expect(games).toBeGreaterThan(0);
    expect(r.text()).toContain(`${name} for your team, playoffs included: ${games} games, `);
    await r.key("6");
    const drills = r.rows().filter((x) => x.action.startsWith("guyDrill:"));
    expect(drills.length).toBeGreaterThan(0);
    for (const d of drills) expect([d.on, d.reason]).toEqual([false, "your season is over"]);
    expect(r.text()).toContain(`${name} for your team, playoffs included: ${games} games, `);
  });
});

// ---------------------------------------------------------------- the other states

describe("States: old saves, a trade, a failed save; Screens 5", () => {
  it("an old save: Pick your guy on the hub, then his line starts at the first week kept", async () => {
    const r = await opened(3);
    const old = structuredClone(r.state) as unknown as { training?: unknown };
    delete old.training;
    await r.load(old as unknown as FranchiseState);
    expect(r.row("6").label).toBe("Pick your guy");
    await r.ask({ op: "simTo", week: 6 });
    expect(r.row("6").label).toBe("Pick your guy");
    const c = r.view.candidates.find((x) => x.starter && x.position === "WR" && x.star !== null) as TrainingCandidate;
    await r.ask({ op: "setProject", playerId: c.playerId });
    let first = 6;
    while (!r.state.season.schedule.some((x) => x.week === first && [x.home, x.away].includes(r.state.settings.userTeam))) first++;
    for (let w = 6; w <= first; w++) await r.simWeek();
    expect(r.text()).toContain(`Since week ${first}`);
  });

  it("the trade screen warns while he is in the offer; traded away, the hub says so and his gains go with him", async () => {
    const r = await someone((c) => away(3, 8)(c) && c.position !== "K");
    const id = r.him.playerId;
    const { rating } = r.him.star;
    const name = last(r.him.name);
    await r.key("6");
    await r.key("1");
    await r.home();
    const up = skillOf(r.state, id, rating);
    await r.key("5");
    if (r.top() === "tradePartner") await r.key("Enter");
    expect(r.top()).toBe("trade");
    const t = (r.stack.at(-1) as unknown as { t: { offer: { give: string[]; get: string[] } } }).t;
    const warning = `${name} is your guy. If this goes through, you'll pick another.`;
    expect(r.text()).not.toContain(warning);
    t.offer = { ...t.offer, give: [id] };
    expect(r.text()).toContain(warning);
    await tradeAway(r);
    expect(r.state.training?.project).toBeNull();
    const row = r.row("6");
    expect(`${row.label}${row.note === undefined ? "" : `. ${row.note}`}`.replace(/\.?$/, ".")).toBe(`${name} was traded. Pick your guy.`);
    expect(skillOf(r.state, id, rating)).toBe(up);
    expect(r.view.trainingsLeft).toBe(9);
    await r.key("6");
    expect(r.top()).toBe("pickGuy");
  });

  it("traded away before his first training, the hub still says so", async () => {
    const r = await someone((c) => away(3, 8)(c) && c.position !== "K");
    const name = last(r.him.name);
    expect(mine(r.state)).toEqual([]);
    await tradeAway(r);
    const row = r.row("6");
    expect(`${row.label}${row.note === undefined ? "" : `. ${row.note}`}`.replace(/\.?$/, ".")).toBe(`${name} was traded. Pick your guy.`);
  });

  it("a save that fails: \"Couldn't save the training.\" and the old rating, on the first drill too", async () => {
    const r = await someone(away(3, 8));
    const id = r.him.playerId;
    const { rating, value } = r.him.star;
    // The stored record is the state before the drill.
    (r.hh.app["fr"] as unknown as Record<string, unknown>)["record"] = { writtenAt: "2026-12-25T00:00:00Z", save: structuredClone(r.state) };
    await r.key("6");
    const was = r.rows().map((x) => [x.label, x.on]);
    const app = r.hh.app as unknown as Record<string, unknown>;
    let words = "";
    app["storeFranchise"] = (_s: unknown, failed?: () => string) => void (words = failed?.() ?? "");
    await r.key(r.rows().find((x) => x.action === `guyDrill:${rating}`)?.key as string);
    expect(words).toBe("Couldn't save the training.");
    expect(skillOf(r.state, id, rating)).toBe(value);
    expect(r.rows().map((x) => [x.label, x.on])).toEqual(was);
    expect(r.view.trainingsLeft).toBe(10);
  });

  it("the roster has his tag on his row alone and his season line above", async () => {
    const r = await someone((c) => away(3, 8)(c) && c.position !== "K");
    const p = r.him;
    await r.simWeek();
    await r.key("3");
    expect(r.top()).toBe("fRoster");
    const top = r.stack.at(-1) as unknown as { unit: number; sel: number };
    let tags = 0;
    for (let unit = 0; unit < 3; unit++) {
      Object.assign(top, { unit, sel: 0 });
      const frame = r.hh.call<FakeEl>("menuFrame");
      const rows = frame.querySelectorAll("tr").filter((e) => e.textContent.includes("Your guy"));
      tags += rows.length;
      for (const e of rows) expect(e.textContent).toContain(initial(p.name));
      if (r.him.season.games > 0) expect(frame.textContent).toContain(`${last(p.name)} for your team, playoffs included: ${r.him.season.games} game`);
    }
    expect(tags).toBe(1);
  });

  it("his first star play in a simmed week: week results say so once, in that week", async () => {
    // Whoever on the team made a star play first, sim or not: a team with one in the first weeks.
    for (const seed of SEEDS) {
      const r = await opened(seed);
      await r.ask({ op: "simTo", week: 5 });
      const first = (r.state.training?.lines ?? []).flatMap((l) => Object.entries(l.players).filter(([id, x]) => x.starPlays > 0 && r.view.candidates.some((c) => c.playerId === id && c.star !== null)).map(([id]) => ({ id, week: r.state.season.schedule.find((g) => g.id === l.gameId)?.week as number })))[0];
      if (first === undefined) continue;
      const q = await opened(seed);
      await q.ask({ op: "setProject", playerId: first.id });
      const name = last(q.him.name);
      const weeks: number[] = [];
      for (let w = 1; w <= 5; w++) {
        const text = await q.simWeek();
        if (text.includes(`${name} made his first star play.`)) weeks.push(w);
      }
      const made = (q.state.training?.lines ?? []).find((l) => (l.players[first.id]?.starPlays ?? 0) > 0);
      if (made === undefined) continue;
      expect(weeks).toEqual([q.state.season.schedule.find((g) => g.id === made.gameId)?.week]);
      return;
    }
    throw new Error("no star play in any league's first weeks");
  });
});
