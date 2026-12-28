// The States table of docs/specs/m5-rosters-design.md where the engineer's tests don't reach it, the
// averages (Roster and Pregame), RD10's touch path, parts that are switched off, and "old saves
// unchanged" and E7 (docs/specs/m5-rosters-systems.md).

import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, PlayerView, Position, TeamSummary, TradeOffer } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { FakeEl, installFakeDom } from "./fake-dom";
import { ME, Rig, data, drafted, prepare, summary, withHurt, withInjuryRate, worker } from "./m5-roster-spec-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const prep = prepare(withInjuryRate(0));
let season: FranchiseState;
/** Two weeks in, nobody hurt. */
let later: FranchiseState;
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  season = drafted(prep, 61);
  const w = worker(prep, season);
  w.want({ op: "simTo", week: 3 }, "sim");
  later = structuredClone(w.state);
});

const at = (s: FranchiseState, p: Position, teamId = ME): PlayerView[] => [...summary(prep, s, teamId).positions[p].players];
const load = (s: FranchiseState): Promise<Rig> => new Rig(prep).load(s);
/** A state with the user's order changed. */
function ordered(s: FranchiseState, position: Position, place: number, p = prep): FranchiseState {
  const w = worker(p, s);
  const men = w.want({ op: "teamSummary", teamId: ME }, "teamSummary").summary.positions[position].players;
  w.want({ op: "moveUpDepth", position, playerId: men[place]?.id as string }, "depth");
  return structuredClone(w.state);
}
const NEW_WORDS = /Snaps|Stamina|Plays about|Your order|Move up|Automatic|Out \d+ game|Out for the season|Plays hurt|healthy|can't get hurt|Hurt: |Back: |nflverse|1 out|2 out/;

describe("the States table", () => {
  it("Loading: the words, with M and A off", async () => {
    const r = await load(season);
    r.hh.call("openRoster", ME);
    expect(r.text()).toContain("Loading the roster...");
    for (const k of ["M", "A"]) expect(r.row(k).on, k).toBe(false);
    await r.settle();
    expect(r.text()).not.toContain("Loading the roster...");
    expect(r.row("M").reason).toBe("already first");
  });

  it("only one man there: \"no one else at K\", and the key only gives the reason", async () => {
    expect(at(season, "K")).toHaveLength(1);
    const r = await load(season);
    await r.key("3");
    await r.key("ArrowLeft");
    await r.to(at(season, "K")[0]?.id as string);
    expect(r.row("M")).toMatchObject({ on: false, reason: "no one else at K" });
    const before = JSON.stringify(r.state);
    await r.key("m");
    expect(JSON.stringify(r.state)).toBe(before);
  });

  it("eliminated or season over: M and A off on the roster and the card, \"your season is over\"", async () => {
    const w = worker(prep, later);
    w.want({ op: "simTo", week: 19 }, "sim");
    w.want({ op: "simTo", week: 22 }, "sim");
    const r = await load(w.state);
    await r.key("3");
    expect(r.top.id).toBe("fRoster");
    for (const k of ["M", "A"]) expect(r.row(k)).toMatchObject({ on: false, reason: "your season is over" });
    await r.key("Enter");
    for (const k of ["M", "A"]) expect(r.row(k)).toMatchObject({ on: false, reason: "your season is over" });
    const before = JSON.stringify(r.state);
    await r.key("m");
    expect(JSON.stringify(r.state)).toBe(before);
  });

  it("a save that fails with the card open: \"Couldn't save the order.\", the old order on the card and the roster, the same man", async () => {
    const r = await load(season);
    const rb = at(season, "RB");
    await r.key("3");
    await r.to(rb[1]?.id as string);
    await r.key("Enter");
    // Storage is on and there is none in node: the write fails as a full or blocked one would.
    r.hh.app["storage"] = true;
    await r.key("m");
    await vi.waitFor(async () => {
      await r.settle();
      expect(r.status).toBe("Couldn't save the order.");
    });
    await r.settle();
    expect(at(r.state, "RB")).toEqual(rb);
    expect(r.top.id).toBe("fCard");
    expect((r.top["players"] as PlayerView[])[r.top["index"] as number]?.id).toBe(rb[1]?.id);
    expect(r.row("M").on).toBe(true);
    await r.key("Escape");
    expect(r.lines().filter((l) => l.pos === "RB").map((l) => l.id)).toEqual(rb.map((p) => p.id));
    expect(r.text()).not.toContain("Your order");
  });

  it("if he has to play hurt, his hub row and his screen say \"Plays hurt\" and he can't drill", async () => {
    const wr = at(later, "WR");
    const min = summary(prep, later).positions.WR.min;
    // Too few healthy by one: the one with the fewest games left plays.
    const outs = wr.slice(0, wr.length - min + 1);
    const guy = outs.find((p) => Math.max(p.skills["hands"] ?? 0, p.ratings.speed, p.skills["routeRunning"] ?? 0) < 90) as PlayerView;
    const w = worker(prep, withHurt(later, ...outs.map((p) => [p.id, p.id === guy.id ? 1 : 5] as const)));
    w.want({ op: "setProject", playerId: guy.id }, "training");
    const r = await load(w.state);
    expect(r.row("6").note).toMatch(/^Plays hurt\b/);
    await r.key("6");
    const text = r.text();
    expect(text).toContain("Plays hurt");
    expect(text).not.toContain("Out 1 game");
    for (const x of r.rows().filter((y) => y.action.startsWith("guyDrill:"))) expect(x).toMatchObject({ on: false, reason: "he's hurt" });
    expect(r.rows().find((x) => x.label === "Change your guy")?.on).toBe(true);
  });

  it("an injured man traded leaves with his injury, the order closes up, and a new player goes above the first man he outrates", async () => {
    // His order: the third back first.
    const mine = ordered(later, "RB", 2);
    const order = at(mine, "RB").length;
    const first = worker(prep, mine);
    first.want({ op: "moveUpDepth", position: "RB", playerId: at(mine, "RB")[1]?.id as string }, "depth");
    const state = structuredClone(first.state);
    const rb = at(state, "RB");
    expect(rb).toHaveLength(order);
    const gone = rb[1] as PlayerView;
    const hurtState = withHurt(state, [gone.id, 1]);
    // The first swap of him for a back of theirs that a partner takes.
    const w = worker(prep, hurtState);
    let offer: TradeOffer | undefined;
    for (const t of hurtState.teams.filter((x) => x.id !== ME)) {
      for (const p of at(hurtState, "RB", t.id)) {
        const o: TradeOffer = { partner: t.id, give: [gone.id], get: [p.id] };
        if (offer === undefined && w.want({ op: "evaluateTrade", offer: o }, "trade").preview.answer.code === "accepted") offer = o;
      }
    }
    expect(offer, "some partner takes him for one of its backs").toBeDefined();
    const { partner, get } = offer as TradeOffer;
    w.want({ op: "proposeTrade", offer: offer as TradeOffer }, "tradeProposed");
    const r = await load(w.state);
    await r.key("3");
    const now = r.lines().filter((l) => l.pos === "RB");
    const stay = rb.filter((p) => p.id !== gone.id);
    const newcomer = at(w.state, "RB").find((p) => p.id === get[0]) as PlayerView;
    const spot = stay.findIndex((p) => p.overall < newcomer.overall);
    const want = stay.map((p) => p.id);
    want.splice(spot < 0 ? want.length : spot, 0, newcomer.id);
    expect(now.map((l) => l.id)).toEqual(want);
    expect(now.map((l) => l.depth.replace(/ ?Your order$/, ""))).toEqual(want.map((_x, i) => ["1st", "2nd", "3rd"][i] ?? `${i + 1}th`));
    r.hh.call("openRoster", partner);
    await r.settle();
    expect(r.lines().find((l) => l.id === gone.id)?.depth).toBe("Out 1 game");
    expect(r.state.injuries).toEqual(hurtState.injuries);
  });
});

describe("team and unit averages count the men who will play this week, on Roster and Pregame", () => {
  const UNITS = [["QB", "RB", "WR", "TE", "OL"], ["DL", "LB", "CB", "S"], ["K", "P"]] as const;
  /** By hand: the first healthy men of each position's order, as many as start. */
  const starters = (t: TeamSummary, out: ReadonlySet<string>, pos: Position): number[] => t.positions[pos].players.filter((p) => !out.has(p.id)).slice(0, t.positions[pos].min).map((p) => p.overall);
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

  it("with the best man out at most positions and a changed order", async () => {
    const state = ordered(ordered(later, "OL", 6), "CB", 3);
    const healthy = summary(prep, state);
    const out = (["QB", "RB", "WR", "TE", "DL", "LB", "S"] as const).map((p) => healthy.positions[p].players[0]?.id as string);
    const s = withHurt(state, ...out.map((id) => [id, 3] as const));
    const t = summary(prep, s);
    const gone = new Set(out);
    const team = mean(UNITS.flat().flatMap((p) => starters(t, gone, p)));
    expect(team).not.toBeCloseTo(mean(UNITS.flat().flatMap((p) => starters(healthy, new Set(), p))), 1);
    const r = await load(s);
    await r.key("3");
    expect(r.text()).toContain(`${(Math.round(team * 10) / 10).toFixed(1)} Team average`);

    await r.hub();
    await r.key("1");
    expect(r.top.id).toBe("pregame");
    const game = (r.hh.app["fr"] as unknown as { season: { play: { game: { home: string; away: string } } } }).season.play.game;
    const tape = (r.frame().querySelectorAll(".tape-row") as unknown as FakeEl[]).map((row) => row.attrs.get("aria-label"));
    const sideOf = (teamId: string, u: number): number => {
      const sum = teamId === ME ? t : summary(prep, s, teamId);
      return Math.round(Math.round(10 * mean((UNITS[u] as readonly Position[]).flatMap((p) => starters(sum, teamId === ME ? gone : new Set(), p)))) / 10);
    };
    expect(tape).toEqual(["Offense", "Defense", "Special teams"].map((label, u) => `${label}: away ${sideOf(game.away, u)}, home ${sideOf(game.home, u)}`));
  });
});

describe("RD10: touch alone changes a starter and undoes it", () => {
  /** A tap on the button with this key, as the menu hears a finger. */
  function tap(r: Rig, frame: FakeEl, key: string): void {
    const b = frame.querySelectorAll(`button[data-key="${key}"]`)[0];
    expect(b, `a button for ${key}`).toBeDefined();
    const root = r.hh.app["root"] as unknown as { menu: FakeEl };
    root.menu.replaceChildren(frame);
    r.hh.app["clicks" as never] ??= new ClickPicker() as never;
    (globalThis as unknown as { document: { elementFromPoint: () => unknown } }).document.elementFromPoint = () => b;
    const e = { button: 0, clientX: 1, clientY: 1, pointerId: 1, pointerType: "touch" };
    r.hh.call("onRowPointerDown", e);
    r.hh.call("onRowPointerUp", e);
  }
  const rows = (f: FakeEl): FakeEl[] => (f.querySelectorAll("tr") as unknown as FakeEl[]).slice(1);

  it("tap a row, Move up on the card, Automatic, Back; and the same two keys under the list", async () => {
    const r = await load(season);
    const qb = at(season, "QB");
    await r.key("3");
    r.hh.app["inputMode"] = "touch";
    rows(r.frame())[1]?.fire("click");
    await r.settle();
    expect(r.top.id).toBe("fCard");
    tap(r, r.frame(), "M");
    await r.settle();
    expect(at(r.state, "QB")[0]?.id).toBe(qb[1]?.id);
    tap(r, r.frame(), "A");
    await r.settle();
    expect(at(r.state, "QB")).toEqual(qb);
    // docs/specs/m2-close-and-back.md: Close, not an Esc key in the legend.
    const close = r.frame().querySelector(".close-btn");
    close?.fire("pointerdown", { button: 0, pointerType: "touch" });
    close?.fire("click", { detail: 1 });
    await r.settle();
    expect(r.top.id).toBe("fRoster");

    // The list's own keys act on the highlighted man: the one he opened.
    tap(r, r.frame(), "M");
    await r.settle();
    expect(at(r.state, "QB")[0]?.id).toBe(qb[1]?.id);
    tap(r, r.frame(), "A");
    await r.settle();
    expect(at(r.state, "QB")).toEqual(qb);
  });

  it("keyboard alone, on the card", async () => {
    const r = await load(season);
    const rb = at(season, "RB");
    await r.key("3");
    await r.to(rb[1]?.id as string);
    await r.key("Enter");
    await r.key("m");
    expect(at(r.state, "RB")[0]?.id).toBe(rb[1]?.id);
    await r.key("a");
    expect(at(r.state, "RB")).toEqual(rb);
  });

  it("the order is still there after leaving and loading the save again", async () => {
    const r = await load(season);
    const rb = at(season, "RB");
    await r.key("3");
    await r.to(rb[1]?.id as string);
    await r.key("m");
    const saved = (r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save;
    const again = await load(structuredClone(saved));
    await again.key("3");
    expect(again.lines().filter((l) => l.pos === "RB")[0]).toMatchObject({ id: rb[1]?.id, depth: "1st Your order" });
  });
});

describe("a switch that is off draws nothing of its part", () => {
  async function visit(only: "depth" | "rotation" | "injuries"): Promise<{ roster: string; card: string; keys: string[]; hubNote: string | undefined; depth: string; other: string }> {
    const s = structuredClone(later) as FranchiseState & { settings: { roster: Record<string, boolean> } };
    s.settings.roster = { depth: false, rotation: false, injuries: false, [only]: true };
    const rb = at(later, "RB")[0] as PlayerView;
    const r = await load(withHurt(s, [rb.id, 3]));
    const hubNote = r.row("3").note;
    await r.key("3");
    const roster = r.text();
    const keys = r.rows().map((x) => x.key);
    const depth = r.lines().find((l) => l.id === rb.id)?.depth as string;
    await r.to(rb.id);
    await r.key("Enter");
    const card = r.text();
    await r.hub();
    await r.key("5");
    await r.key("Enter");
    const other = r.text();
    return { roster, card, keys, hubNote, depth, other };
  }

  it("depth only: M and A and 1st, 2nd; no snaps, stamina or injuries", async () => {
    const v = await visit("depth");
    expect(v.keys).toEqual(["1", "V", "Enter", "M", "A", "Esc"]);
    expect(v.depth).toBe("1st");
    expect(v.hubNote).toBeUndefined();
    for (const text of [v.roster, v.card, v.other]) expect(text).not.toMatch(/Snaps|Stamina|Plays about|Out \d+ game|Plays hurt/);
  });

  it("rotation only: snaps and stamina; no keys and no injuries", async () => {
    const v = await visit("rotation");
    expect(v.keys).toEqual(["1", "V", "Enter", "Esc"]);
    expect(v.roster).toContain("Snaps: about how much he'll play.");
    expect(v.card).toContain("Stamina");
    expect(v.hubNote).toBeUndefined();
    for (const text of [v.roster, v.card, v.other]) expect(text).not.toMatch(/Your order|Move up|Automatic|Out \d+ game|Plays hurt/);
  });

  it("injuries only: games out; no keys, snaps or stamina, and Depth as it was before", async () => {
    const v = await visit("injuries");
    expect(v.keys).toEqual(["1", "V", "Enter", "Esc"]);
    expect(v.depth).toBe("Out 3 games");
    expect(v.hubNote).toBe("1 out, 1 starter");
    for (const text of [v.roster, v.card, v.other]) expect(text).not.toMatch(/Snaps|Stamina|Plays about|Your order|Move up|Automatic/);
  });
});

describe("old saves unchanged", () => {
  const old = (): FranchiseState => {
    const s = structuredClone(season) as FranchiseState & { settings: { roster?: unknown }; stamina?: unknown };
    delete s.settings.roster;
    delete s.stamina;
    return s;
  };
  /** The data as it was before M5: no snap shares, injury rates or roster numbers. */
  const before = (): FranchiseData => {
    const d = structuredClone(data) as unknown as Record<string, unknown>;
    for (const k of ["snapShares", "injuryRates", "rosterPlay"]) delete d[k];
    return d as unknown as FranchiseData;
  };

  it("the same weeks and the same played game give the same save with and without the M5 data, and no new fields", () => {
    const run = (d: FranchiseData): FranchiseState => {
      const w = worker(prepare(d), old());
      w.want({ op: "simTo", week: 4 }, "sim");
      let step = w.want({ op: "startUserGame" }, "userGame");
      while (step.request !== null) step = w.want({ op: "answerUserGame", answer: scriptedAnswer(step.request as DecisionRequest) }, "userGame");
      w.want({ op: "simWeek", includeUser: true }, "sim");
      w.want({ op: "simTo", week: 8 }, "sim");
      return structuredClone(w.state);
    };
    // The full data, rates as shipped: an old save must not read them.
    const now = run(data);
    expect(now).toEqual(run(before()));
    for (const k of ["depth", "stamina", "injuries"]) expect(Object.keys(now)).not.toContain(k);
    expect(now.settings).not.toHaveProperty("roster");
  });

  it("no screen of an old franchise says anything new", async () => {
    const w = worker(prep, old());
    w.want({ op: "simTo", week: 3 }, "sim");
    const r = await load(w.state);
    const seen: string[] = [r.text()];
    for (const keys of [["3"], ["3", "Enter"], ["5", "Enter"], ["6"], ["1"], ["Escape"], ["2"]]) {
      await r.hub();
      for (const k of keys) await r.key(k);
      seen.push(r.text());
    }
    for (const text of seen) expect(text).not.toMatch(NEW_WORDS);
    // And in his game: no injury line.
    await r.hub();
    await r.key("1");
    await r.key("1");
    const game = r.hh.app["game"] as unknown as { request: DecisionRequest | null; hurt?: unknown[] };
    for (let i = 0; i < 20 && game.request !== null; i++) {
      r.hh.call("sendAnswer", game, scriptedAnswer(game.request));
      await r.settle();
      expect((r.hh.call<FakeEl>("lastPlayBlock", game).querySelectorAll(".injury-line") as unknown as FakeEl[]).length).toBe(0);
    }
  });
});

describe("E7: no session call outside the two places that are allowed one", () => {
  it("only the franchise worker (with the hook) and quick play's worker call startSession, answerSession or replaySession", () => {
    const src = join(import.meta.dirname, "../src");
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts")).map((f) => f.split(sep).join("/"));
    const callers = files.filter((f) => /\b(startSession|answerSession|replaySession)\s*[(<]/.test(readFileSync(join(src, f), "utf8"))).sort();
    // deadBall.ts is the wrapper both go through; it passes every argument on.
    expect(callers).toEqual(["engine/deadBall.ts", "engine/franchise.ts", "engine/session.ts"]);
    // In the franchise worker every one of them ends with the game's hook.
    const code = readFileSync(join(src, "engine/franchise.ts"), "utf8");
    const calls = code.match(/\b(startSession|answerSession|replaySession)\([^;]*?\)(?=[;:]| :)/g) ?? [];
    expect(calls).toHaveLength(3);
    for (const c of calls) expect(c).toMatch(/\.lineup\)$/);
  });
});

