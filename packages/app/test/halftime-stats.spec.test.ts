// Spec tests for which stats a screen may show, written from the behavior asked for, not the build:
// 1. Halftime, Final and the box score opened from Final show the stats of the game at that point, and
//    say they're loading until those arrive: never older ones, however late or out of order replies come.
// 2. A reload at Halftime opens Halftime with its stats; a reload anywhere else, the waiting call.
// 3. A player's card shows his line as of the last finished play each time it opens, and during a play
//    "Shown after the play" with nothing that tells how it ends.
// The App runs over the real worker (worker-harness) in quick play and in a franchise. What it should
// show is computed here from the events the worker's own session sent when the game was walked without
// the App. Drawing is stubbed; a test can hold the animation and the box score replies.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, PlayerLine } from "@clipboard-football/shared";
import { boxScore, playerBoxScore, type BoxScore } from "@clipboard-football/sim";
import type { FromWorker, Matchup, ToWorker } from "../src/engine/protocol";
import type { SaveData } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, GameEvent, GameState, Team } from "../src/engine/types";
import { statLine } from "../src/ui/app";
import { NO_PLAY_STAT } from "../src/ui/ratings";
import { drawingStubs, flush, installBrowser, playsOf, type GameNow } from "./auto-defense-support";
import { cardRow, cardText, lastPlay, wantRow } from "./card-reader";
import { appHarness, type FakeEl } from "./fake-dom";
import { prepared, scriptedAnswer } from "./support";
import { openFranchise, savedFranchise, startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

type Mode = "quick play" | "franchise";
type Second = "kicks" | "receives";
interface At {
  readonly events: readonly GameEvent[];
  readonly request: DecisionRequest | null;
  readonly state: GameState | null;
}
/** A whole game walked through the worker with no App: at[k] is where it stood after k answers. */
interface Walk {
  readonly human: Team;
  readonly answers: readonly DecisionAnswer[];
  readonly at: readonly At[];
  /** The answer that ended the first half, and the one that ended the game. */
  readonly half: number;
  readonly end: number;
  /** The save a reload finds after k answers. */
  save(k: number): SaveData | FranchiseState;
}

const rules = prepared().data.engine.rules;
const PENDING = ["penalty", "runoff", "challenge"];
let w: TestWorker;
const walks = {} as Record<Mode, Record<Second, Walk>>;

type StepLike = At & { readonly human: Team };
function walk(first: StepLike, next: (a: DecisionAnswer) => StepLike, salt: number, save: Walk["save"]): Walk {
  const at: At[] = [first];
  const answers: DecisionAnswer[] = [];
  let events = [...first.events];
  for (let s: StepLike = first; s.request !== null; ) {
    const a = scriptedAnswer(s.request, salt);
    answers.push(a);
    s = next(a);
    events = [...events, ...s.events];
    at.push({ events, request: s.request, state: s.state });
  }
  const half = at.findIndex((x) => x.events.some((e) => e.t === "endPeriod" && e.period === rules.game.periodsPerHalf));
  return { human: first.human, answers, at, half, end: at.length - 1, save };
}

function quickWalk(seed: number, human: Team): Walk {
  let base: SaveData | null = null;
  const log: DecisionAnswer[] = [];
  const ask = (m: ToWorker): StepLike => {
    const s = w.send(m).find((x) => x.t === "step");
    if (s?.t !== "step") throw new Error("no step");
    base ??= s.save;
    return s;
  };
  return walk(ask({ t: "newGame", leagueSeed: 2026, seed, human }), (answer) => (log.push(answer), ask({ t: "answer", answer })), seed, (k) => structuredClone({ ...(base as SaveData), log: log.slice(0, k) }));
}

/** The user's open game in the franchise the worker holds. */
function franchiseWalk(salt: number): Walk {
  let base: FranchiseState | null = null;
  const log: DecisionAnswer[] = [];
  const step = (r: ReturnType<TestWorker["franchise"]>): StepLike => {
    if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 300));
    return r;
  };
  const first = step(w.franchise({ op: "startUserGame" }));
  base = savedFranchise(w);
  return walk(first, (answer) => (log.push(answer), step(w.franchise({ op: "answerUserGame", answer }))), salt, (k) => {
    const s = structuredClone(base as FranchiseState);
    return { ...s, userGameInProgress: { ...(s.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>), log: log.slice(0, k) } };
  });
}

const second = (g: Walk): Second => (g.at[g.half]?.state?.toss.secondHalfReceiver === g.human ? "receives" : "kicks");

beforeAll(async () => {
  installBrowser();
  w = await startWorker();
  const both = (mode: Mode, make: (i: number) => Walk): void => {
    const found: Partial<Record<Second, Walk>> = {};
    for (let i = 0; i < 8 && (found.kicks === undefined || found.receives === undefined); i++) {
      const g = make(i);
      found[second(g)] ??= g;
    }
    if (found.kicks === undefined || found.receives === undefined) throw new Error(`${mode}: the human never both kicks and receives`);
    walks[mode] = { kicks: found.kicks, receives: found.receives };
  };
  both("quick play", (i) => quickWalk(i + 1, i % 2 === 0 ? "home" : "away"));
  openFranchise(w, 2026);
  both("franchise", (i) => {
    // Another week, another opponent and toss.
    if (i > 0) w.franchise({ op: "simWeek", includeUser: true });
    return franchiseWalk(i + 1);
  });
});

// ---------------------------------------------------------------- what the stats should be

interface Stats {
  readonly box: BoxScore;
  readonly players: readonly PlayerLine[];
}
function statsOf(events: readonly GameEvent[], state: GameState | null): Stats {
  const record = { events, final: state } as unknown as Parameters<typeof boxScore>[0];
  return { box: boxScore(record, rules), players: Object.values(playerBoxScore(record, rules).players) };
}
const statsAt = (g: Walk, k: number): Stats => statsOf((g.at[k] as At).events, (g.at[k] as At).state);
/** The first half's plays and nothing after them. */
function halfStats(g: Walk): Stats {
  const { events, state } = g.at[g.half] as At;
  return statsOf(events.slice(0, events.findIndex((e) => e.t === "endPeriod" && e.period === rules.game.periodsPerHalf) + 1), state);
}
const lineOf = (s: Stats, id: string): string | null => {
  const l = s.players.find((x) => x.id === id);
  return l === undefined ? null : statLine(l);
};

/** The row a player's card should have for his line in these stats. */
const cardLineOf = (r: Rig, s: Stats, id: string): string | null => {
  const l = s.players.find((x) => x.id === id);
  const p = [r.game.matchup.home, r.game.matchup.away].flatMap((t) => t.pool.players).find((x) => x.id === id);
  return l === undefined || p === undefined ? null : wantRow(p.position, l);
};

// ---------------------------------------------------------------- the App over the worker

type Top = { id: string; team?: Team };
const textOf = (els: readonly FakeEl[]): string => els.map((e) => e.textContent).join(" ");

class Rig {
  readonly h;
  private readonly inbox: FromWorker[] = [];
  /** Box score replies the App hasn't got yet, oldest first. */
  readonly boxes: FromWorker[] = [];
  /** The players M steps through. */
  marks: string[] = [];
  private quickSave: SaveData | null = null;
  private hold: Promise<void> | null = null;
  private go: () => void = () => undefined;

  constructor(readonly g: Walk, readonly mode: Mode, matchup: Matchup) {
    this.h = appHarness({ matchup, human: g.human });
    const stubs = drawingStubs({ animated: [], said: [], now: () => this.game, hold: () => this.hold });
    Object.assign(stubs["animator"] as object, { skip: () => this.finishPlay(), marks: () => this.marks.map((id) => ({ id, x: 0, y: 0 })) });
    Object.assign(this.h.app, stubs, {
      game: null,
      stack: [{ id: "title" }],
      hasSave: false,
      checking: false,
      ranks: new Map(),
      cardTrail: { open: () => undefined, close: () => undefined },
      persist: (s: SaveData) => void (this.quickSave = structuredClone(s)),
      // The worker takes a message as it is sent; its replies wait here until the App gets them.
      client: { send: (m: ToWorker) => w.send(m).forEach((r) => (r.t === "box" ? this.boxes : this.inbox).push(r)) },
    });
  }
  get game(): GameNow {
    return this.h.app["game"] as unknown as GameNow;
  }
  get stack(): Top[] {
    return this.h.app["stack"] as unknown as Top[];
  }
  get top(): Top {
    return this.stack.at(-1) as Top;
  }
  get animating(): boolean {
    return this.h.app["animating"] as unknown as boolean;
  }
  /** What a reload would find now. */
  get saved(): SaveData | FranchiseState {
    const s = this.mode === "quick play" ? this.quickSave : (this.h.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save;
    return structuredClone(s as SaveData | FranchiseState);
  }
  /** Everything but box score replies reaches the App, until nothing more comes. */
  async settle(): Promise<void> {
    do {
      for (let m = this.inbox.shift(); m !== undefined; m = this.inbox.shift()) this.h.call("onWorker", m);
      for (let i = 0; i < 5; i++) await flush();
    } while (this.inbox.length > 0);
    if (["simError", "saveError", "franchiseSaveError"].includes(this.top.id)) throw new Error(JSON.stringify(this.top));
  }
  async deliver(m: FromWorker | undefined): Promise<void> {
    if (m === undefined) throw new Error("the App asked for no box score");
    this.h.call("onWorker", m);
    await this.settle();
  }
  async deliverBoxes(): Promise<void> {
    for (let m = this.boxes.shift(); m !== undefined; m = this.boxes.shift()) await this.deliver(m);
  }
  async key(key: string): Promise<void> {
    this.h.call("onKey", { key, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  /** Picks the row of the screen on top with this action, by its key. */
  async pick(action: string): Promise<void> {
    const row = this.h.call<{ rows: { key: string; action: string }[] }>("screenModel").rows.find((r) => r.action === action);
    if (row === undefined) throw new Error(`${this.top.id} has no ${action}`);
    await this.key(row.key === "Esc" ? "Escape" : row.key);
  }
  /** Gives the walk's answers k to `to` - 1. */
  async answer(k: number, to = k + 1): Promise<void> {
    for (let i = k; i < to; i++) {
      expect(this.game.request?.seq).toBe((this.g.answers[i] as DecisionAnswer).seq);
      this.h.call("sendAnswer", this.game, this.g.answers[i]);
      await this.settle();
    }
  }
  holdPlay(): void {
    this.hold = new Promise((r) => (this.go = r));
  }
  finishPlay(): void {
    this.hold = null;
    this.go();
  }
  /** The screen on top, as it draws its content. */
  body(): FakeEl[] {
    return this.h.call<FakeEl[]>("screenBody", this.top);
  }
}

/** The page loaded with this save: the App at the front, then the way back into the game. */
async function reload(g: Walk, mode: Mode, save: SaveData | FranchiseState): Promise<Rig> {
  const m = w.send({ t: "matchup", leagueSeed: 2026, seed: 1 })[0];
  if (m?.t !== "matchup") throw new Error("no matchup");
  const r = new Rig(g, mode, m.matchup);
  if (mode === "quick play") (r.h.app as unknown as { client: { send(m: ToWorker): void } }).client.send({ t: "resume", save });
  else {
    r.h.call("storeFranchise", save);
    r.h.call("act", { id: "franchise" }, { key: "1", label: "", on: true, action: "franchiseContinue" });
    await r.settle();
    // The hub's Resume the game, then Pregame's Resume.
    expect(r.top.id).toBe("hub");
    await r.key("1");
    expect(r.top.id).toBe("pregame");
    await r.key("1");
  }
  await r.settle();
  return r;
}
const open = (g: Walk, mode: Mode, k: number): Promise<Rig> => reload(g, mode, g.save(k));

// ---------------------------------------------------------------- reading the screens

const rowsOf = (els: readonly FakeEl[]): string[][] => els.flatMap((e) => [e, ...e.all()]).filter((e) => e.tagName === "tr").map((r) => r.elements.map((c) => c.textContent));
const row = (els: readonly FakeEl[], name: string): string[] | undefined => rowsOf(els).find((r) => r[0] === name)?.slice(1);
const topPlayers = (els: readonly FakeEl[]): string[] => els.flatMap((e) => [e, ...e.all()]).filter((e) => e.tagName === "p" && /^#\d+ .+: /.test(e.textContent)).map((e) => e.textContent);
const teamRows = (s: Stats): Record<string, string[]> => {
  const { away, home } = s.box;
  const of = (f: (t: typeof away) => string | number): string[] => [String(f(away)), String(f(home))];
  return { "Total yards": of((t) => t.rushYards + t.passYards - t.sackYards), Turnovers: of((t) => t.interceptions + t.fumblesLost), "3rd down": of((t) => `${t.thirdDownConversions}-${t.thirdDownAttempts}`) };
};
const nameOf = (r: Rig, id: string): string => {
  const { home, away } = r.game.matchup;
  const p = [...home.pool.players, ...away.pool.players].find((x) => x.id === id);
  return `#${p?.number} ${p?.name}`;
};

function expectTopPlayers(r: Rig, s: Stats): void {
  const shown = topPlayers(r.body());
  expect(shown.length, "top players on the screen").toBe(3);
  const right = s.players.map((l) => `${nameOf(r, l.id)}: ${statLine(l)}`);
  for (const line of shown) expect(right).toContain(line);
}
function expectHalftime(r: Rig, s: Stats): void {
  expect(r.top.id).toBe("halftime");
  const els = r.body();
  for (const [name, cells] of Object.entries(teamRows(s))) expect(row(els, name), name).toEqual(cells);
  expectTopPlayers(r, s);
  expect(textOf(els)).not.toMatch(/loading/i);
}
/** The screen says its stats are on their way and has no player's or team's numbers. */
function expectLoading(r: Rig): void {
  const els = r.body();
  expect(topPlayers(els), "no top players yet").toEqual([]);
  for (const name of ["Total yards", "Turnovers", "3rd down", "First downs"]) expect(row(els, name), name).toBeUndefined();
  expect(textOf(els), `${r.top.id} says it is loading`).toMatch(/loading/i);
}
async function expectBoxScore(r: Rig, s: Stats): Promise<void> {
  expect(r.top.id).toBe("box");
  await r.key("1");
  const els = r.body();
  for (const [name, cells] of Object.entries({ ...teamRows(s), "First downs": [String(s.box.away.firstDowns), String(s.box.home.firstDowns)] })) expect(row(els, name), name).toEqual(cells);
  const who = (l: PlayerLine): string => `${nameOf(r, l.id)} (${r.game.matchup[l.team].nickname})`;
  await r.key("2");
  const passers = s.players.filter((l) => l.passing !== undefined);
  expect(passers.length).toBeGreaterThan(1);
  for (const l of passers) expect(row(r.body(), who(l))?.slice(0, 2)).toEqual([`${l.passing?.completions}/${l.passing?.attempts}`, String(l.passing?.yards)]);
  await r.key("3");
  const tacklers = s.players.filter((l) => l.defense !== undefined);
  expect(rowsOf(r.body()).filter((x) => x[0]?.startsWith("#") && x.length === 6).map((x) => x.slice(0, 2)).sort()).toEqual(tacklers.map((l) => [who(l), String(l.defense?.tackles)]).sort());
  await r.key("5");
  expect(textOf(r.body())).not.toMatch(/loading/i);
}

/**
 * The App just before answer `to` was given, having opened the box score twice some calls earlier: the
 * first reply came, the second is still on its way. Then the answers up to `to`.
 */
async function withOldBox(g: Walk, mode: Mode, to: number, right: Stats): Promise<{ r: Rig; late: FromWorker }> {
  const from = to - 12;
  const old = statsAt(g, from);
  expect(teamRows(old), "the older box score reads differently").not.toEqual(teamRows(right));
  const r = await open(g, mode, from);
  for (let i = 0; i < 2; i++) {
    await r.key("l");
    expect(r.top.id).toBe("box");
    if (i === 0) await r.deliverBoxes();
    await r.key("l");
    expect(r.top.id).toBe("game");
  }
  expect(r.boxes.length).toBe(1);
  const late = r.boxes.shift() as FromWorker;
  await r.answer(from, to);
  return { r, late };
}

// ---------------------------------------------------------------- the tests

const MODES: Mode[] = ["quick play", "franchise"];
const SECOND: Second[] = ["kicks", "receives"];

describe.each(MODES)("1. stats match the game at that point: %s", (mode) => {
  describe.each(SECOND)("Halftime, the human %s next", (side) => {
    it("says it's loading, through a late older reply, then shows the first half's stats", async () => {
      const g = walks[mode][side];
      const { r, late } = await withOldBox(g, mode, g.half, halfStats(g));
      expect(r.top.id).toBe("halftime");
      expectLoading(r);
      await r.deliver(late);
      expectLoading(r);
      await r.deliverBoxes();
      expectHalftime(r, halfStats(g));
    });

    it("keeps the first half's stats when an older reply comes after them", async () => {
      const g = walks[mode][side];
      const { r, late } = await withOldBox(g, mode, g.half, halfStats(g));
      await r.deliverBoxes();
      expectHalftime(r, halfStats(g));
      await r.deliver(late);
      expectHalftime(r, halfStats(g));
    });
  });

  it("Final never shows older numbers, through a late older reply, then shows the game's stats", async () => {
    const g = walks[mode].kicks;
    const { r, late } = await withOldBox(g, mode, g.end, statsAt(g, g.end));
    expect(r.top.id).toBe("end");
    expect(topPlayers(r.body())).toEqual([]);
    await r.deliver(late);
    expect(topPlayers(r.body())).toEqual([]);
    await r.deliverBoxes();
    expectTopPlayers(r, statsAt(g, g.end));
  });

  it("Final says its stats are loading until they arrive", async () => {
    const g = walks[mode].kicks;
    const r = await open(g, mode, g.end - 1);
    await r.answer(g.end - 1);
    expect(r.top.id).toBe("end");
    expectLoading(r);
  });

  it("the box score opened from Final says it's loading on every tab, through a late older reply, then shows the game's stats", async () => {
    const g = walks[mode].kicks;
    const { r, late } = await withOldBox(g, mode, g.end, statsAt(g, g.end));
    await r.pick("box");
    expect(r.top.id).toBe("box");
    const everyTab = async (): Promise<void> => {
      for (const tab of ["1", "2", "3", "4", "5"]) {
        await r.key(tab);
        expectLoading(r);
        expect(rowsOf(r.body()), `tab ${tab} has no numbers`).toEqual([]);
      }
    };
    await everyTab();
    await r.deliver(late);
    await everyTab();
    await r.deliverBoxes();
    await expectBoxScore(r, statsAt(g, g.end));
    await r.pick("back");
    expect(r.top.id).toBe("end");
    expectTopPlayers(r, statsAt(g, g.end));
  });

  it("Final and its box score keep the game's stats when an older reply comes after them", async () => {
    const g = walks[mode].kicks;
    const { r, late } = await withOldBox(g, mode, g.end, statsAt(g, g.end));
    await r.deliverBoxes();
    await r.pick("box");
    await r.deliverBoxes();
    await expectBoxScore(r, statsAt(g, g.end));
    await r.deliver(late);
    await expectBoxScore(r, statsAt(g, g.end));
    await r.pick("back");
    expectTopPlayers(r, statsAt(g, g.end));
  });
});

describe.each(MODES)("2. reloading: %s", (mode) => {
  it.each(SECOND)("at Halftime opens Halftime with its stats, then goes on to the call; the human %s next", async (side) => {
    const g = walks[mode][side];
    const before = await open(g, mode, g.half - 1);
    await before.answer(g.half - 1);
    expect(before.top.id).toBe("halftime");
    const r = await reload(g, mode, before.saved);
    expect(r.top.id).toBe("halftime");
    expectLoading(r);
    await r.deliverBoxes();
    expectHalftime(r, halfStats(g));
    await r.pick("continue");
    expect(r.stack.map((o) => o.id)).toEqual(["game"]);
    expect(r.game.request).toEqual(g.at[g.half]?.request);
    expect(r.game.menu).not.toBeNull();
  });

  it.each(SECOND)("anywhere else goes to the waiting call; the human %s in the second half", async (side) => {
    const g = walks[mode][side];
    const ended = (p: number): number => g.at.findIndex((x) => x.events.some((e) => e.t === "endPeriod" && e.period === p));
    const ruling = g.at.findIndex((x) => PENDING.includes(x.request?.kind ?? ""));
    expect(ruling).toBeGreaterThan(0);
    const spots = { "the coin toss": 0, "mid first quarter": 12, "the end of the 1st": ended(1), "the half's last call": g.half - 1, "after the second half's first call": g.half + 1, "the end of the 3rd": ended(3), "the game's last call": g.end - 1, "a ruling": ruling };
    for (const [name, k] of Object.entries(spots)) {
      const r = await open(g, mode, k);
      expect(r.stack.map((o) => o.id), name).toEqual(["game"]);
      expect(r.game.request, name).toEqual(g.at[k]?.request);
      expect(r.game.menu, name).not.toBeNull();
    }
  });
});

const DURING = "Shown after the play";

interface Case {
  /** The answer that runs the play (the call before it is at `k` - 1), and a later one his line moves again by. */
  readonly k: number;
  readonly later: number;
  readonly id: string;
}
const cases = new Map<Mode, Case>();
/** A play from an ordinary call to an ordinary call that changes the line of a player who has one. */
function playFor(g: Walk, mode: Mode): Case {
  const known = cases.get(mode);
  if (known !== undefined) return known;
  const plain = (k: number): boolean => !PENDING.includes(g.at[k]?.request?.kind ?? "") && g.at[k]?.request?.kind !== "continue";
  for (let k = 10; k < g.half - 10; k++) {
    const [was, now] = [statsAt(g, k - 1), statsAt(g, k)];
    if (!plain(k - 1) || !plain(k) || playsOf(g.at[k]?.events ?? []).length !== playsOf(g.at[k - 1]?.events ?? []).length + 1) continue;
    for (const { id } of now.players) {
      const [a, b] = [lineOf(was, id), lineOf(now, id)];
      if (a === null || a === b) continue;
      for (let later = k + 1; later < g.half; later++) {
        const c = lineOf(statsAt(g, later), id);
        if (!plain(later) || c === b || c === a) continue;
        cases.set(mode, { k, later, id });
        return { k, later, id };
      }
    }
  }
  throw new Error("no such play");
}

/** Opens and closes his card from one place, and reads its line of the game and the rest of what it says. */
interface Place {
  open(r: Rig, id: string): Promise<void>;
  close(r: Rig): Promise<void>;
  line(r: Rig): string;
  /** The items of Last play, which only the card on the field has. */
  thisPlay(r: Rig): string[];
  text(r: Rig): string;
}
const field: Place = {
  async open(r, id) {
    r.marks = [id];
    await r.key("m");
    expect(r.h.app["markCard"]).toBe(id);
  },
  async close(r) {
    await r.key("Escape");
    expect(r.h.app["markCard"]).toBeNull();
  },
  line: (r) => cardRow(r.h.call<FakeEl[]>("markCardContent"), "game"),
  thisPlay: (r) => lastPlay(r.h.call<FakeEl[]>("markCardContent"), NO_PLAY_STAT),
  text: (r) => cardText(r.h.call<FakeEl[]>("markCardContent")),
};
const roster: Place = {
  async open(r, id) {
    const { matchup } = r.game;
    const team: Team = matchup.home.pool.players.some((p) => p.id === id) ? "home" : "away";
    for (const unit of ["Offense", "Defense", "Special teams", "Special", "Kicking"]) {
      const sel = r.h.call<string[]>("rosterIds", team, unit).indexOf(id);
      if (sel < 0) continue;
      r.h.call("openOverlay", { id: "roster", team, unit, sel });
      // During a play Enter does nothing, so the card opens as Enter opens it.
      if (r.animating) r.h.call("openCard", r.h.call<string[]>("rosterIds", team, unit), sel);
      else await r.key("Enter");
      await r.settle();
      expect(r.top.id).toBe("card");
      return;
    }
    throw new Error(`${id} is on no roster`);
  },
  close(r) {
    r.h.call("back");
    r.h.call("back");
    expect(r.top.id).toBe("game");
    return Promise.resolve();
  },
  line: (r) => cardRow(r.body(), "game"),
  thisPlay: () => [],
  text: (r) => cardText(r.body()),
};
const PLACES = [["the field", field], ["the roster", roster]] as const;

describe.each(MODES)("3. a player's card: %s", (mode) => {
  describe.each(PLACES)("opened from %s", (_name, place) => {
    it("shows his line as of the last finished play each time it opens, and loading before it, never an older one", async () => {
      const g = walks[mode].kicks;
      const { k, later, id } = playFor(g, mode);
      const r = await open(g, mode, k - 1);
      let at = k - 1;
      for (const to of [k - 1, k, later]) {
        await r.answer(at, to);
        at = to;
        await place.open(r, id);
        expect(place.line(r), `after answer ${to}, before the reply`).toMatch(/loading/i);
        await r.deliverBoxes();
        expect(place.line(r), `after answer ${to}`).toBe(cardLineOf(r, statsAt(g, to), id));
        await place.close(r);
      }
    });

    it.each(["plays out", "is skipped"])("during a play says it's shown after it and gives nothing away; once it %s, the new line", async (how) => {
      const g = walks[mode].kicks;
      const { k, id } = playFor(g, mode);
      const r = await open(g, mode, k - 1);
      const [was, now] = [cardLineOf(r, statsAt(g, k - 1), id) as string, cardLineOf(r, statsAt(g, k), id) as string];
      await place.open(r, id);
      await r.deliverBoxes();
      expect(place.line(r)).toBe(was);
      const before = place.thisPlay(r);
      await place.close(r);

      r.holdPlay();
      await r.answer(k - 1);
      expect(r.animating).toBe(true);
      await place.open(r, id);
      // Whatever the App asked the worker, which has already counted the play, comes back during it.
      for (const when of ["as it opens", "after any reply"]) {
        expect.soft(place.line(r), when).toBe(DURING);
        expect.soft(place.text(r), when).not.toContain(now);
        for (const x of place.thisPlay(r)) expect.soft(before, `Last play, ${when}`).toContain(x);
        await r.deliverBoxes();
      }
      await place.close(r);

      if (how === "is skipped") await r.key(" ");
      else r.finishPlay();
      await r.settle();
      expect(r.animating).toBe(false);
      await place.open(r, id);
      expect(place.line(r)).not.toBe(was);
      await r.deliverBoxes();
      expect(place.line(r)).toBe(now);
    });
  });

  it("left open on the field through a play, it gets the new line when the play ends", async () => {
    const g = walks[mode].kicks;
    const { k, id } = playFor(g, mode);
    const r = await open(g, mode, k - 1);
    r.holdPlay();
    await r.answer(k - 1);
    await field.open(r, id);
    expect(field.line(r)).toBe(DURING);
    await r.key(" ");
    expect(r.animating).toBe(false);
    expect(field.line(r)).toMatch(/loading/i);
    await r.deliverBoxes();
    expect(field.line(r)).toBe(cardLineOf(r, statsAt(g, k), id));
  });

  it("during a play that ends in a ruling to make, it says it's shown after the play too", async () => {
    // A play whose penalty, run-off or challenge is still to be decided is drawn before it counts.
    const [g, k] = SECOND.map((s) => walks[mode][s]).flatMap((x) => x.at.map((_, i) => [x, i] as const)).find(([x, i]) => i > 10 && i < x.end && PENDING.includes(x.at[i]?.request?.kind ?? "") && !PENDING.includes(x.at[i - 1]?.request?.kind ?? "")) as readonly [Walk, number];
    const id = statsAt(g, k - 1).players[0]?.id as string;
    const r = await open(g, mode, k - 1);
    await field.open(r, id);
    await r.deliverBoxes();
    expect(field.line(r)).toBe(cardLineOf(r, statsAt(g, k - 1), id));
    await field.close(r);
    r.holdPlay();
    await r.answer(k - 1);
    expect(r.animating).toBe(true);
    await field.open(r, id);
    expect(field.line(r)).toBe(DURING);
  });
});
